import ts from "typescript";

const arrayMutators = [
  "copyWithin",
  "fill",
  "pop",
  "push",
  "reverse",
  "shift",
  "sort",
  "splice",
  "unshift",
];
const collectionMutators = ["add", "clear", "delete", "set"];
const objectMutators = ["assign", "defineProperties", "defineProperty", "setPrototypeOf"];
const reflectMutators = ["defineProperty", "deleteProperty", "set", "setPrototypeOf"];

export function isTypedArray(name) {
  return /^(?:(?:Int|Uint)(?:8|16|32)|Uint8Clamped|Float(?:16|32|64)|Big(?:Int|Uint)64)Array$/.test(
    name ?? "",
  );
}

export function unwrap(node) {
  if (
    ts.isParenthesizedExpression(node) ||
    ts.isAsExpression(node) ||
    ts.isTypeAssertionExpression(node) ||
    ts.isSatisfiesExpression(node) ||
    ts.isNonNullExpression(node)
  ) {
    return unwrap(node.expression);
  }
  return node;
}

function accessName(node) {
  if (ts.isPropertyAccessExpression(node)) return node.name.text;
  if (
    ts.isElementAccessExpression(node) &&
    (ts.isStringLiteralLike(node.argumentExpression) ||
      ts.isNumericLiteral(node.argumentExpression))
  ) {
    return node.argumentExpression.text;
  }
}

function isAccess(node) {
  return ts.isPropertyAccessExpression(node) || ts.isElementAccessExpression(node);
}

function duringModuleLoad(node) {
  for (let parent = node.parent; parent; parent = parent.parent) {
    if (ts.isFunctionLike(parent)) {
      let expression = parent;
      while (ts.isParenthesizedExpression(expression.parent)) expression = expression.parent;
      if (!ts.isCallExpression(expression.parent) || expression.parent.expression !== expression)
        return false;
    }
    if (
      ts.isPropertyDeclaration(parent) &&
      !(ts.getCombinedModifierFlags(parent) & ts.ModifierFlags.Static)
    ) {
      return false;
    }
  }
  return true;
}

function mutatingMethod(checker, receiver, name) {
  const type = checker.getTypeAtLocation(receiver);
  const collection = type.getSymbol()?.getName();
  if (checker.isArrayType(type) || checker.isTupleType(type)) return arrayMutators.includes(name);
  if (isTypedArray(collection)) return arrayMutators.includes(name) || name === "set";
  return (
    ["Map", "Set", "WeakMap", "WeakSet"].includes(collection) && collectionMutators.includes(name)
  );
}

/** Find writes in this module to tracked bindings, including imports and nested callbacks. */
export function inspectModuleMutations(program, source, bindings, report) {
  const checker = program.getTypeChecker();

  function globalName(identifier) {
    if (!ts.isIdentifier(identifier)) return undefined;
    const declarations = checker.getSymbolAtLocation(identifier)?.declarations;
    if (declarations?.some((d) => !program.isSourceFileDefaultLibrary(d.getSourceFile())))
      return undefined;
    return identifier.text;
  }

  function origin(target, seen = new Set()) {
    const node = unwrap(target);
    if (isAccess(node)) {
      const property = ts.isPropertyAccessExpression(node)
        ? checker.getSymbolAtLocation(node.name)
        : checker.getPropertyOfType(
            checker.getTypeAtLocation(node.expression),
            accessName(node) ?? "",
          );
      return bindingOrigin(property, seen) ?? origin(node.expression, seen);
    }
    if (!ts.isIdentifier(node)) return undefined;
    const global = globalName(node);
    if (global === "globalThis" || global === "window") return { global };

    return bindingOrigin(checker.getSymbolAtLocation(node), seen);
  }

  function bindingOrigin(symbol, seen) {
    if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
    if (!symbol || seen.has(symbol)) return undefined;
    seen.add(symbol);
    const declaration = symbol.valueDeclaration;
    if (
      declaration &&
      ts.isVariableDeclaration(declaration) &&
      declaration.initializer &&
      declaration.parent.flags & ts.NodeFlags.Const
    ) {
      const alias = origin(declaration.initializer, seen);
      if (alias) return alias;
    }
    return bindings.get(symbol);
  }

  function retainedWrite(site, binding) {
    if (!binding.closures) return true;
    for (let parent = site.parent; parent; parent = parent.parent) {
      if (binding.closures.has(parent)) return true;
    }
    return false;
  }

  function write(site, target) {
    const root = origin(target);
    if (root?.global) {
      const text = target.getText(source);
      const explicit =
        text === root.global ||
        text.startsWith(`${root.global}.`) ||
        text.startsWith(`${root.global}[`);
      const name = explicit ? text : root.global;
      report(site, name, "global state write");
    } else if (root && retainedWrite(site, root)) {
      report(site, root.name, "module state mutated");
    }
  }

  function assigned(site, target) {
    const node = unwrap(target);
    if (isAccess(node)) write(site, node);
    if (ts.isIdentifier(node)) {
      const binding = bindings.get(checker.getSymbolAtLocation(node));
      if (binding?.closures && retainedWrite(site, binding))
        report(site, binding.name, "module state mutated");
    }
    if (ts.isArrayLiteralExpression(node)) {
      for (const element of node.elements) assigned(site, element);
    }
    if (ts.isObjectLiteralExpression(node)) {
      for (const property of node.properties) {
        if (ts.isPropertyAssignment(property)) assigned(site, property.initializer);
        if (ts.isSpreadAssignment(property)) assigned(site, property.expression);
      }
    }
    if (ts.isSpreadElement(node)) assigned(site, node.expression);
    if (ts.isBinaryExpression(node)) assigned(site, node.left);
  }

  function inspectCall(node) {
    const callee = unwrap(node.expression);
    if (!isAccess(callee)) return;
    const method = accessName(callee);
    const receiver = callee.expression;
    const global = globalName(unwrap(receiver));
    const target = node.arguments[0];
    if (
      target &&
      ((global === "Object" && objectMutators.includes(method)) ||
        (global === "Reflect" && reflectMutators.includes(method)))
    ) {
      write(node, target);
      return;
    }
    const root = origin(receiver);
    if (!root) return;
    if (root.global && method === "addEventListener" && duringModuleLoad(node)) {
      report(node, `${root.global}.addEventListener`, "module global listener");
    } else if (mutatingMethod(checker, receiver, method)) {
      write(node, receiver);
    }
  }

  function visit(node) {
    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind >= ts.SyntaxKind.FirstAssignment &&
      node.operatorToken.kind <= ts.SyntaxKind.LastAssignment
    ) {
      assigned(node, node.left);
    } else if (ts.isDeleteExpression(node)) {
      assigned(node, node.expression);
    } else if (
      (ts.isPrefixUnaryExpression(node) || ts.isPostfixUnaryExpression(node)) &&
      (node.operator === ts.SyntaxKind.PlusPlusToken ||
        node.operator === ts.SyntaxKind.MinusMinusToken)
    ) {
      assigned(node, node.operand);
    } else if (ts.isCallExpression(node)) {
      inspectCall(node);
    }
    ts.forEachChild(node, visit);
  }

  visit(source);
}
