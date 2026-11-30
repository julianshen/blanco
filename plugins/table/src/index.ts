import type { CommandDefinition } from "@blanco/editor";
import type { Cleanup, JsonValue, Result } from "@blanco/model";
import type { PresentationPlugin } from "@blanco/react";
import { TableInspector } from "./inspector";
import { paintTable } from "./painter";
import {
  TABLE_COMMANDS,
  TABLE_MANIFEST,
  createTableRules,
  jsonRecord,
  planTableCommand,
  tableEntity,
  tableFields,
} from "./rules";

function register(operations: readonly (() => Result<Cleanup>)[]): Result<Cleanup> {
  const cleanups: Cleanup[] = [];
  const dispose = (): void => {
    for (const cleanup of cleanups.splice(0).reverse()) cleanup();
  };
  for (const operation of operations) {
    const result = operation();
    if (!result.ok) {
      dispose();
      return result;
    }
    cleanups.push(result.value);
  }
  return { ok: true, value: dispose };
}

function command(id: string, description: string): CommandDefinition {
  function inputForRule(input: JsonValue, newPartId: () => string): JsonValue {
    return id === TABLE_COMMANDS.add && jsonRecord(input)
      ? { ...input, partId: newPartId() }
      : input;
  }
  return {
    id,
    describe: () => description,
    availability({ session }, input) {
      const { kind } = session.status();
      if (kind === "opening" || kind === "closed" || kind === "read-only")
        return { available: false, reason: "Session is read-only" };
      const scene = session.snapshot().scene;
      const candidate = inputForRule(input, () => {
        const node = jsonRecord(input)
          ? scene.nodes.find(({ id }) => id === input["nodeId"])
          : undefined;
        const used = new Set(node ? tableFields(node).map(({ partId }) => partId) : []);
        let serial = 0;
        while (used.has(`preview-field-${String(serial)}`)) serial += 1;
        return `preview-field-${String(serial)}`;
      });
      const plan = planTableCommand(scene, session.role, id, candidate);
      return plan.ok ? { available: true } : { available: false, reason: plan.problem.message };
    },
    run(context, input) {
      const { session } = context;
      const result = session.submit(
        [{ op: "domain.run", command: id, input: inputForRule(input, () => context.newId()) }],
        {
          description,
        },
      );
      return result.ok
        ? { ok: true, value: { affected: result.value.affected, receipt: result.value } }
        : result;
    },
  };
}

export const tablePlugin: PresentationPlugin = {
  manifest: TABLE_MANIFEST,
  activate(registry) {
    return register([
      () => registry.registerRules(createTableRules()),
      () => registry.registerShape(tableEntity),
      () => registry.registerPainter(tableEntity.type, paintTable),
      () => registry.registerCommand(command(TABLE_COMMANDS.add, "Add table field")),
      () => registry.registerCommand(command(TABLE_COMMANDS.rename, "Rename table field")),
      () => registry.registerCommand(command(TABLE_COMMANDS.move, "Reorder table field")),
      () => registry.registerCommand(command(TABLE_COMMANDS.remove, "Remove table field")),
    ]);
  },
  present(registry) {
    return registry.registerPanel("table.fields", {
      title: "Table fields",
      appliesTo: (selection) => selection.length === 1 && selection[0]?.type === tableEntity.type,
      sidebar: TableInspector,
      sheet: TableInspector,
    });
  },
};
