import path from "node:path";
import ts from "typescript";
import { createClosureInspector } from "./module-closures.js";
import { inspectModuleMutations, isTypedArray } from "./module-mutations.js";

const clientPackages = ["editor", "konva", "react", "export", "local", "shared-client"];
const collections = ["Map", "Set", "WeakMap", "WeakSet"];

function declaredInStandardLibrary(program, symbol) {
  return symbol?.declarations?.some((entry) =>
    program.isSourceFileDefaultLibrary(entry.getSourceFile()),
  );
}

function inspectModuleBindings(program, source, bindings, report, inspectRetained) {
  const checker = program.getTypeChecker();

  function inspectCollection(type, name, declaration, ancestors, instance = false) {
    if (!type || ancestors.has(type)) return;
    const symbol = type.getSymbol();
    const collection = symbol?.getName();
    if (collections.includes(collection) && declaredInStandardLibrary(program, symbol)) {
      report(declaration, name, `mutable module ${collection}`);
      return;
    }

    if (
      instance &&
      (collection === "Array" || isTypedArray(collection)) &&
      declaredInStandardLibrary(program, symbol)
    ) {
      report(declaration, name, `mutable module ${collection}`);
      return;
    }

    ancestors.add(type);
    if (type.isUnionOrIntersection()) {
      for (const member of type.types)
        inspectCollection(member, name, declaration, ancestors, instance);
    } else if (
      type.aliasSymbol?.getName() === "Readonly" &&
      declaredInStandardLibrary(program, type.aliasSymbol)
    ) {
      // Object.freeze does not prevent Map.set, Set.add or their weak counterparts.
      inspectCollection(type.aliasTypeArguments?.[0], name, declaration, ancestors, instance);
    } else if (checker.isArrayType(type) || checker.isTupleType(type)) {
      for (const [index, argument] of checker.getTypeArguments(type).entries()) {
        inspectCollection(argument, `${name}[${index}]`, declaration, ancestors, instance);
      }
    } else if (symbol?.declarations?.some(ts.isObjectLiteralExpression)) {
      for (const property of checker.getPropertiesOfType(type)) {
        const key = property.getName();
        inspectCollection(
          checker.getTypeOfSymbolAtLocation(property, declaration),
          `${name}.${key}`,
          declaration,
          ancestors,
          instance,
        );
      }
    } else if (!ancestors.has(symbol) && symbol?.declarations?.some(ts.isClassLike)) {
      ancestors.add(symbol);
      for (const base of checker.getBaseTypes(type) ?? []) {
        inspectCollection(base, name, declaration, ancestors, true);
      }
      for (const property of checker.getPropertiesOfType(type)) {
        if (!property.declarations?.some((d) => ts.isPropertyDeclaration(d) || ts.isParameter(d)))
          continue;
        inspectCollection(
          checker.getTypeOfSymbolAtLocation(property, declaration),
          `${name}.${property.valueDeclaration?.name?.getText() ?? property.getName()}`,
          declaration,
          ancestors,
          true,
        );
      }
      ancestors.delete(symbol);
    }
    ancestors.delete(type);
  }

  function remember(name, label, declaration) {
    if (
      !ts.isIdentifier(name) &&
      (ts.isObjectBindingPattern(name) || ts.isArrayBindingPattern(name))
    ) {
      for (const element of name.elements) {
        if (ts.isBindingElement(element))
          remember(element.name, element.name.getText(source), declaration);
      }
      return;
    }
    const symbol = checker.getSymbolAtLocation(name);
    if (symbol) bindings.set(symbol, { name: label });
    inspectCollection(checker.getTypeAtLocation(name), label, declaration, new Set());
  }

  function inspectClass(node) {
    for (const member of node.members) {
      if (!ts.isPropertyDeclaration(member)) continue;
      const flags = ts.getCombinedModifierFlags(member);
      if (!(flags & ts.ModifierFlags.Static) || flags & ts.ModifierFlags.Ambient) continue;
      const name = `${node.name?.getText(source) ?? "class"}.${member.name.getText(source)}`;
      if (!(flags & ts.ModifierFlags.Readonly)) report(member, name, "writable static field");
      remember(member.name, name, member);
      if (member.initializer) inspectRetained(member.initializer);
    }
  }

  function visit(node) {
    if (ts.isFunctionLike(node) || ts.isTypeNode(node)) return;
    if (
      (ts.isVariableStatement(node) || ts.isModuleDeclaration(node) || ts.isClassLike(node)) &&
      ts.getCombinedModifierFlags(node) & ts.ModifierFlags.Ambient
    ) {
      return;
    }
    if (ts.isClassLike(node)) {
      inspectClass(node);
      return;
    }
    if (ts.isVariableDeclarationList(node)) {
      const direct =
        ts.isVariableStatement(node.parent) &&
        (ts.isSourceFile(node.parent.parent) || ts.isModuleBlock(node.parent.parent));
      const immutable = node.flags & ts.NodeFlags.Const;
      const hoisted = !(node.flags & ts.NodeFlags.BlockScoped);
      for (const declaration of node.declarations) {
        const name = declaration.name.getText(source);
        if (!immutable && (direct || hoisted)) report(declaration, name, "writable module binding");
        if (direct && declaration.initializer) {
          if (immutable) remember(declaration.name, name, declaration);
          inspectRetained(declaration.initializer);
        }
      }
    }
    if (ts.isExportAssignment(node)) inspectRetained(node.expression);
    if (ts.isExportAssignment(node) && !node.isExportEquals) {
      const value = ts.skipParentheses(node.expression);
      if (ts.isObjectLiteralExpression(value) || ts.isArrayLiteralExpression(value))
        report(node, "default", "mutable default export");
      if (!ts.isIdentifier(value))
        inspectCollection(checker.getTypeAtLocation(value), "default", node, new Set());
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
}

function inspectModules(program, sources) {
  const modules = sources.filter((source) => !source.isDeclarationFile);
  const bindings = new Map();
  const inspectRetained = createClosureInspector(
    program.getTypeChecker(),
    new Set(modules),
    bindings,
  );
  const findings = new Set();
  const reporter = (source) => (site, name, reason) => {
    const { line, character } = source.getLineAndCharacterOfPosition(site.getStart(source));
    findings.add(`${source.fileName}:${line + 1}:${character + 1}: ${name}: ${reason}`);
  };

  // Collect each declaration before following writes from its importing modules.
  for (const source of modules)
    inspectModuleBindings(program, source, bindings, reporter(source), inspectRetained);
  for (const source of modules) inspectModuleMutations(program, source, bindings, reporter(source));
  return [...findings];
}

/** Find writable bindings and mutable collections retained by a source module. */
export function moduleStateViolations(program, source) {
  return inspectModules(program, [source]);
}

/** Run the module scope check across client package and plugin source. */
export function clientModuleState(root) {
  const pluginRoot = path.join(root, "plugins");
  const directories = [
    ...clientPackages.map((pkg) => path.join(root, "packages", pkg, "src")),
    ...ts.sys.getDirectories(pluginRoot).map((pkg) => path.join(pluginRoot, pkg, "src")),
  ];
  const files = directories.flatMap((directory) =>
    ts.sys.readDirectory(
      directory,
      [".ts", ".tsx", ".mts", ".cts", ".js", ".jsx", ".mjs", ".cjs"],
      ["**/*.test.*", "**/*.spec.*", "**/node_modules/**"],
    ),
  );
  const program = ts.createProgram(files, {
    target: ts.ScriptTarget.ES2023,
    module: ts.ModuleKind.Preserve,
    moduleResolution: ts.ModuleResolutionKind.Bundler,
    jsx: ts.JsxEmit.ReactJSX,
    allowJs: true,
    types: [],
  });
  return inspectModules(
    program,
    files.map((file) => program.getSourceFile(file)),
  ).map((finding) => path.relative(root, finding));
}
