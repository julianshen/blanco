import { readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

const SDK_PACKAGES = ["model", "session", "editor", "react"];

function engineDeclaration(declarations) {
  for (const declaration of declarations ?? []) {
    const file = declaration.getSourceFile().fileName.replaceAll("\\", "/");
    const relativeFile = file.split("/node_modules/").at(-1);
    if (relativeFile === file) continue;
    const [scopeOrPackage, scopedPackage] = relativeFile.split("/");
    const name = scopeOrPackage === "@types" ? scopedPackage : scopeOrPackage;
    if (
      ["konva", "react-konva", "yjs", "lib0", "@radix-ui"].includes(name) ||
      name.startsWith("y-")
    ) {
      return `node_modules/${relativeFile}`;
    }
  }
  return undefined;
}

function declarationTypes(declaration, checker, add) {
  function scan(node, label) {
    if (!node) return;
    if (ts.isTypeReferenceNode(node) || ts.isTypeQueryNode(node)) {
      const symbol = checker.getSymbolAtLocation(node.typeName ?? node.exprName);
      add("symbol", symbol, `${label} ${(node.typeName ?? node.exprName).getText()}`);
    } else if (ts.isImportTypeNode(node) && node.qualifier) {
      add(
        "symbol",
        checker.getSymbolAtLocation(node.qualifier),
        `${label} ${node.qualifier.getText()}`,
      );
    }
    if (ts.isTypeReferenceNode(node) || ts.isTypeQueryNode(node) || ts.isImportTypeNode(node)) {
      for (const [index, argument] of (node.typeArguments ?? []).entries()) {
        scan(argument, `${label} type argument ${index + 1}`);
      }
      return;
    }
    ts.forEachChild(node, (child) => scan(child, label));
  }

  // The checker can erase a reference, for example in EngineNode["id"] or a
  // type alias for a primitive. Inspect annotations too, without entering bodies.
  scan(ts.isTypeNode(declaration) ? declaration : declaration.type, "annotation");
  if (declaration.name && ts.isComputedPropertyName(declaration.name)) {
    add("type", checker.getTypeAtLocation(declaration.name.expression), "property key");
  }
  for (const parameter of declaration.typeParameters ?? []) {
    scan(parameter.constraint, `${parameter.name.text} extends`);
    scan(parameter.default, `${parameter.name.text} default`);
  }
  for (const clause of declaration.heritageClauses ?? []) {
    const label = clause.token === ts.SyntaxKind.ExtendsKeyword ? "extends" : "implements";
    for (const base of clause.types) {
      add(
        "symbol",
        checker.getSymbolAtLocation(base.expression),
        `${label} ${base.expression.getText()}`,
      );
      add("type", checker.getTypeAtLocation(base), label);
      for (const argument of base.typeArguments ?? []) scan(argument, `${label} type argument`);
    }
  }
}

function walkSymbol(symbol, checker, add) {
  if (symbol.flags & ts.SymbolFlags.Alias) {
    const target = checker.getAliasedSymbol(symbol);
    add("symbol", target, target.getName() === symbol.getName() ? "" : target.getName());
    return;
  }
  for (const declaration of symbol.declarations ?? []) {
    if (ts.isFunctionLike(declaration) && checker.isImplementationOfOverload(declaration)) continue;
    declarationTypes(declaration, checker, add);
    if (ts.isSetAccessorDeclaration(declaration)) {
      add("signature", checker.getSignatureFromDeclaration(declaration), "set");
    }
  }
  if (symbol.flags & ts.SymbolFlags.Type) {
    add("type", checker.getDeclaredTypeOfSymbol(symbol), "");
  }
  if (symbol.flags & ts.SymbolFlags.Value) {
    add("type", checker.getTypeOfSymbol(symbol), "");
  }
  if (symbol.flags & ts.SymbolFlags.Module) {
    for (const member of checker.getExportsOfModule(symbol)) {
      add("symbol", member, member.getName());
    }
  }
}

function walkSignature(signature, checker, add) {
  add("type", checker.getReturnTypeOfSignature(signature), "return");
  for (const parameter of signature.getParameters()) {
    add("symbol", parameter, `parameter ${parameter.getName()}`);
  }
  add("symbol", signature.thisParameter, "this");
  for (const parameter of signature.getTypeParameters() ?? []) {
    add("type", parameter, `type parameter ${parameter.getSymbol()?.getName() ?? ""}`);
  }
  add("type", checker.getTypePredicateOfSignature(signature)?.type, "type predicate");
  const declaration = signature.getDeclaration();
  if (declaration) declarationTypes(declaration, checker, add);
}

function walkType(type, checker, add) {
  add("symbol", type.aliasSymbol, type.aliasSymbol?.getName());
  const symbol = type.getSymbol();
  add("symbol", symbol, symbol?.getName().startsWith("__") ? "" : symbol?.getName());
  for (const [index, argument] of (type.aliasTypeArguments ?? []).entries()) {
    add("type", argument, `type argument ${index + 1}`);
  }

  // A recursive alias can produce infinitely many instantiated shapes. Its
  // declaration and each supplied argument are already queued above.
  if (
    type.aliasSymbol &&
    type.aliasTypeArguments?.length &&
    checker.getDeclaredTypeOfSymbol(type.aliasSymbol) !== type
  ) {
    return;
  }
  if (type.isUnionOrIntersection()) {
    for (const member of type.types) add("type", member, "");
    return;
  }
  if (type.isTypeParameter()) {
    add("type", type.getConstraint(), "extends");
    add("type", type.getDefault(), "default");
    return;
  }
  if (type.flags & ts.TypeFlags.Conditional) {
    add("type", type.checkType, "conditional input");
    add("type", type.extendsType, "extends");
    add("type", checker.getTypeFromTypeNode(type.root.node.trueType), "true branch");
    add("type", checker.getTypeFromTypeNode(type.root.node.falseType), "false branch");
  }
  if (type.flags & ts.TypeFlags.IndexedAccess) {
    add("type", type.objectType, "indexed object");
    add("type", type.indexType, "index");
  }
  if (type.flags & (ts.TypeFlags.Index | ts.TypeFlags.StringMapping)) {
    add("type", type.type, "operand");
  }
  if (type.flags & ts.TypeFlags.TemplateLiteral) {
    for (const part of type.types) add("type", part, "template argument");
  }
  if (type.flags & ts.TypeFlags.Substitution) {
    add("type", type.baseType, "base");
    add("type", type.constraint, "constraint");
  }
  if (!(type.flags & ts.TypeFlags.Object)) return;

  if (type.objectFlags & ts.ObjectFlags.Reference) {
    for (const [index, argument] of checker.getTypeArguments(type).entries()) {
      add("type", argument, `type argument ${index + 1}`);
    }
    // Expand the generic declaration once. Expanding every instantiated shape
    // can generate an unbounded family, such as Loop<Loop<T>>.
    if (type.target !== type) {
      add("type", type.target, "");
      return;
    }
  }
  for (const member of checker.getPropertiesOfType(type)) {
    const hidden = member.declarations?.some(
      (declaration) =>
        (declaration.name && ts.isPrivateIdentifier(declaration.name)) ||
        ts.getCombinedModifierFlags(declaration) & ts.ModifierFlags.Private,
    );
    if (!hidden) {
      const name = member.valueDeclaration?.name;
      add(
        "symbol",
        member,
        name && ts.isComputedPropertyName(name) ? name.getText() : member.getName(),
      );
    }
  }
  for (const signature of type.getCallSignatures()) add("signature", signature, "call");
  for (const signature of type.getConstructSignatures()) add("signature", signature, "construct");
  for (const index of checker.getIndexInfosOfType(type)) {
    add("type", index.keyType, "index key");
    add("type", index.type, "index value");
  }
}

const walkers = { symbol: walkSymbol, type: walkType, signature: walkSignature };

function typeGraph(program) {
  const checker = program.getTypeChecker();
  const cache = new Map();
  return function expand(kind, value) {
    if (!cache.has(value)) {
      const declarations =
        kind === "signature" ? [value.getDeclaration()].filter(Boolean) : value.declarations;
      const engine = engineDeclaration(declarations);
      const edges = [];
      cache.set(value, { engine, edges, declarations });
      const defaultLibrary =
        declarations?.length &&
        declarations.every((node) => program.isSourceFileDefaultLibrary(node.getSourceFile()));
      if (!engine && !defaultLibrary) {
        walkers[kind](value, checker, (kind, next, label) => {
          if (next) edges.push({ kind, value: next, label });
        });
      }
    }
    return cache.get(value);
  };
}

function findPath(expand, start, checkSource) {
  const queue = [{ kind: "symbol", value: start, label: "", parent: undefined }];
  const seen = new Set([start]);
  for (const current of queue) {
    const { engine, edges, declarations } = expand(current.kind, current.value);
    for (const declaration of declarations ?? []) checkSource(declaration.getSourceFile());
    if (engine) {
      const steps = [engine];
      for (let step = current; step; step = step.parent) {
        if (step.label) steps.push(step.label);
      }
      return steps.reverse().join(" -> ");
    }
    for (const edge of edges) {
      if (!seen.has(edge.value)) {
        seen.add(edge.value);
        queue.push({ ...edge, parent: current });
      }
    }
  }
  return undefined;
}

function assertValidSource(program, source, name) {
  const diagnostics = [
    ...program.getSyntacticDiagnostics(source),
    ...program.getSemanticDiagnostics(source),
  ];
  if (diagnostics.length) {
    const formatted = ts.formatDiagnostics(diagnostics, {
      getCanonicalFileName: (fileName) => fileName,
      getCurrentDirectory: () => "",
      getNewLine: () => "\n",
    });
    throw new Error(`Invalid public entry ${name}:\n${formatted}`);
  }
}

/** Return one declaration path for each public export that reaches a forbidden package. */
export function findEngineTypes(program, entries) {
  const checker = program.getTypeChecker();
  const expand = typeGraph(program);
  const violations = [];
  const validated = new Set();
  for (const { name, fileName } of entries) {
    const source = program.getSourceFile(fileName);
    if (!source) throw new Error(`Could not inspect ${name} at ${fileName}`);
    if (!validated.has(source)) {
      assertValidSource(program, source, name);
      validated.add(source);
    }
    const checkSource = (declarationSource) => {
      if (
        validated.has(declarationSource) ||
        program.isSourceFileDefaultLibrary(declarationSource) ||
        declarationSource.fileName.replaceAll("\\", "/").includes("/node_modules/")
      )
        return;
      assertValidSource(program, declarationSource, name);
      validated.add(declarationSource);
    };
    const module = checker.getSymbolAtLocation(source);
    if (!module) throw new Error(`Could not inspect ${name} at ${fileName}`);
    for (const symbol of checker.getExportsOfModule(module)) {
      const chain = findPath(expand, symbol, checkSource);
      if (chain) violations.push(`${name}.${symbol.getName()} -> ${chain}`);
    }
  }
  return violations;
}

/** Check the public entry points declared by the four SDK package manifests. */
export function workspacePublicTypes(root) {
  const entries = SDK_PACKAGES.flatMap((pkg) => {
    const directory = path.join(root, "packages", pkg);
    const manifest = JSON.parse(readFileSync(path.join(directory, "package.json"), "utf8"));
    return Object.entries(manifest.exports).map(([subpath, target]) => {
      const name = manifest.name + subpath.slice(1);
      if (typeof target !== "string" || subpath.includes("*")) {
        throw new Error(`Unsupported public export mapping for ${name}`);
      }
      return { name, fileName: path.join(directory, target) };
    });
  });
  const configPath = path.join(root, "packages/react/tsconfig.json");
  const read = ts.readConfigFile(configPath, ts.sys.readFile);
  if (read.error) throw new Error(ts.flattenDiagnosticMessageText(read.error.messageText, "\n"));
  const config = ts.parseJsonConfigFileContent(read.config, ts.sys, path.dirname(configPath));
  if (config.errors.length) {
    throw new Error(
      config.errors
        .map((error) => ts.flattenDiagnosticMessageText(error.messageText, "\n"))
        .join("\n"),
    );
  }
  const program = ts.createProgram(
    entries.map(({ fileName }) => fileName),
    config.options,
  );
  return findEngineTypes(program, entries);
}
