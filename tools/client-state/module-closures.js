import ts from "typescript";
import { unwrap } from "./module-mutations.js";

// Walk one execution body without treating nested function definitions as executions.
function forEachBodyNode(body, inspect) {
  function visit(node) {
    if (ts.isFunctionLike(node) || ts.isTypeNode(node) || ts.isClassLike(node)) return;
    inspect(node);
    ts.forEachChild(node, visit);
  }
  visit(body);
}

/** Track bindings retained by callable values constructed in module initializers. */
export function createClosureInspector(checker, sources, bindings) {
  const localsByFactory = new Map();

  function valueOf(node) {
    let value = unwrap(node);
    const seen = new Set();
    while (ts.isIdentifier(value) && !seen.has(value)) {
      seen.add(value);
      const parent = value.parent;
      let symbol =
        ts.isShorthandPropertyAssignment(parent) && parent.name === value
          ? checker.getShorthandAssignmentValueSymbol(parent)
          : checker.getSymbolAtLocation(value);
      if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
      const declaration = symbol?.valueDeclaration;
      if (!declaration || !sources.has(declaration.getSourceFile())) break;
      if (ts.isFunctionDeclaration(declaration)) return declaration;
      if (
        !ts.isVariableDeclaration(declaration) ||
        !declaration.initializer ||
        !(declaration.parent.flags & ts.NodeFlags.Const)
      )
        break;
      value = unwrap(declaration.initializer);
    }
    return value;
  }

  function localsOf(factory) {
    const cached = localsByFactory.get(factory);
    if (cached) return cached;
    const locals = new Map();
    function add(name) {
      if (ts.isIdentifier(name)) {
        const symbol = checker.getSymbolAtLocation(name);
        if (symbol) locals.set(symbol, name.text);
      } else {
        for (const item of name.elements) {
          if (ts.isBindingElement(item)) add(item.name);
        }
      }
    }
    for (const parameter of factory.parameters) add(parameter.name);
    forEachBodyNode(factory.body, (node) => {
      if (ts.isVariableDeclaration(node)) add(node.name);
    });
    localsByFactory.set(factory, locals);
    return locals;
  }

  function capture(closure, factories, seen = new Set()) {
    if (!closure.body || !factories.length || seen.has(closure)) return;
    seen.add(closure);
    for (const factory of factories) {
      for (const [symbol, name] of localsOf(factory)) {
        if (!bindings.has(symbol)) bindings.set(symbol, { name, closures: new Set() });
        bindings.get(symbol).closures?.add(closure);
      }
    }
    // A retained method can write through a local helper declared beside it.
    forEachBodyNode(closure.body, (node) => {
      if (!ts.isCallExpression(node)) return;
      const target = valueOf(node.expression);
      if (ts.isFunctionLike(target)) capture(target, factories, seen);
    });
  }

  function retain(expression, factories = []) {
    const value = valueOf(expression);
    if (ts.isFunctionLike(value)) {
      capture(value, factories);
    } else if (ts.isCallExpression(value)) {
      const factory = valueOf(value.expression);
      if (!ts.isFunctionLike(factory) || !factory.body || factories.includes(factory)) return;
      const nested = [...factories, factory];
      if (ts.isBlock(factory.body)) {
        forEachBodyNode(factory.body, (node) => {
          if (ts.isReturnStatement(node) && node.expression) retain(node.expression, nested);
        });
      } else {
        retain(factory.body, nested);
      }
    } else if (ts.isObjectLiteralExpression(value)) {
      for (const property of value.properties) {
        if (ts.isPropertyAssignment(property)) retain(property.initializer, factories);
        else if (ts.isShorthandPropertyAssignment(property)) retain(property.name, factories);
        else if (ts.isSpreadAssignment(property)) retain(property.expression, factories);
        else if (ts.isFunctionLike(property)) capture(property, factories);
      }
    } else if (ts.isArrayLiteralExpression(value)) {
      for (const element of value.elements) {
        retain(ts.isSpreadElement(element) ? element.expression : element, factories);
      }
    } else if (ts.isConditionalExpression(value)) {
      retain(value.whenTrue, factories);
      retain(value.whenFalse, factories);
    }
  }

  return retain;
}
