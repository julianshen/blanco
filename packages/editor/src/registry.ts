import { runCleanups } from "./cleanup";
import type { Cleanup, Problem, Result } from "@blanco/model";
import {
  coreShapes,
  coreRules,
  createRuleSet,
  type DomainRules,
  type RuleSet,
  type ShapeDefinition,
} from "@blanco/rules";
import type { Session } from "@blanco/session";
import type {
  CommandDefinition,
  Manifest,
  Plugin,
  PluginStatus,
  Registry,
  ToolDefinition,
} from "./contracts";

function problem(
  code: Problem["code"],
  message: string,
  affected?: readonly string[],
): Result<never> {
  return {
    ok: false,
    problem: {
      code,
      message,
      requestId: "editor",
      retryable: false,
      ...(affected ? { affected } : {}),
    },
  };
}

/** Internal registry state for a single editor instance. [draft] */
export interface EditorRegistry {
  readonly shapes: ReadonlyMap<string, ShapeDefinition>;
  readonly tools: ReadonlyMap<string, ToolDefinition>;
  readonly commands: ReadonlyMap<string, CommandDefinition>;
  readonly rules: ReadonlyMap<string, DomainRules>;
  readonly statuses: readonly PluginStatus[];
  activateBuiltIn(
    plugin: Plugin,
    session: Session,
    onToolRemoved: (toolId: string) => void,
    onChange?: () => void,
  ): void;
  activateAll(
    plugins: readonly Plugin[],
    session: Session,
    onToolRemoved: (toolId: string) => void,
    onChange?: () => void,
  ): void;
  dispose(): void;
}

function createPluginRegistry(
  manifest: Manifest,
  shapes: Map<string, ShapeDefinition>,
  tools: Map<string, ToolDefinition>,
  commands: Map<string, CommandDefinition>,
  rules: Map<string, DomainRules>,
  onFailure: (p: Problem) => void,
  onToolRemoved: (toolId: string) => void,
): { readonly registry: Registry; readonly rollback: () => void; readonly cleanups: Cleanup[] } {
  const cleanups: Cleanup[] = [];
  const prefix = `${manifest.id}.`;

  const track = (fn: Cleanup): Cleanup => {
    let called = false;
    const safe: Cleanup = () => {
      if (called) return;
      called = true;
      fn();
    };
    cleanups.push(safe);
    return safe;
  };

  const fail = (
    code: Problem["code"],
    message: string,
    affected?: readonly string[],
  ): Result<Cleanup> => {
    const res = problem(code, message, affected);
    if (!res.ok) onFailure(res.problem);
    return res;
  };

  const registry: Registry = {
    registerShape(definition) {
      if (!definition.type.startsWith(prefix) || !manifest.shapeTypes.includes(definition.type)) {
        return fail(
          "VALIDATION",
          `Shape ${definition.type} is not declared by manifest ${manifest.id}`,
          [definition.type],
        );
      }
      if (shapes.has(definition.type)) {
        return fail("CONFLICT", `Duplicate shape ${definition.type}`, [definition.type]);
      }
      shapes.set(definition.type, definition);
      return {
        ok: true,
        value: track(() => {
          shapes.delete(definition.type);
        }),
      };
    },

    registerTool(definition) {
      if (!definition.id.startsWith(prefix)) {
        return fail("VALIDATION", `Tool ${definition.id} must be prefixed with ${prefix}`, [
          definition.id,
        ]);
      }
      if (tools.has(definition.id)) {
        return fail("CONFLICT", `Duplicate tool ${definition.id}`, [definition.id]);
      }
      tools.set(definition.id, definition);
      return {
        ok: true,
        value: track(() => {
          if (tools.has(definition.id)) {
            try {
              onToolRemoved(definition.id);
            } finally {
              tools.delete(definition.id);
            }
          }
        }),
      };
    },

    registerCommand(definition) {
      if (!definition.id.startsWith(prefix) || !manifest.commands.includes(definition.id)) {
        return fail(
          "VALIDATION",
          `Command ${definition.id} is not declared by manifest ${manifest.id}`,
          [definition.id],
        );
      }
      if (commands.has(definition.id)) {
        return fail("CONFLICT", `Duplicate command ${definition.id}`, [definition.id]);
      }
      commands.set(definition.id, definition);
      return {
        ok: true,
        value: track(() => {
          commands.delete(definition.id);
        }),
      };
    },

    registerRules(domainRules) {
      if (domainRules.pluginId !== manifest.id) {
        return fail(
          "VALIDATION",
          `Rules pluginId ${domainRules.pluginId} does not match manifest ${manifest.id}`,
          [domainRules.pluginId],
        );
      }
      if (rules.has(domainRules.pluginId)) {
        return fail("CONFLICT", `Duplicate rules ${domainRules.pluginId}`, [domainRules.pluginId]);
      }
      rules.set(domainRules.pluginId, domainRules);
      return {
        ok: true,
        value: track(() => {
          rules.delete(domainRules.pluginId);
        }),
      };
    },
  };

  return {
    registry,
    cleanups,
    rollback: () => {
      runCleanups(cleanups);
    },
  };
}

/** Creates an isolated registry for one editor instance. [draft] */
export function createEditorRegistry(): EditorRegistry {
  const shapes = new Map<string, ShapeDefinition>();
  const tools = new Map<string, ToolDefinition>();
  const commands = new Map<string, CommandDefinition>();
  const rules = new Map<string, DomainRules>();
  const statuses: PluginStatus[] = [];
  const activeCleanups: Cleanup[] = [];

  const activate = (
    plugin: Plugin,
    session: Session,
    onToolRemoved: (toolId: string) => void,
    reportStatus: boolean,
    onChange?: () => void,
  ): void => {
    const { manifest } = plugin;
    const status = (state: PluginStatus["state"], failure?: Problem): void => {
      if (reportStatus)
        statuses.push({ id: manifest.id, state, ...(failure ? { problem: failure } : {}) });
    };
    if (manifest.sdkMajor !== 1) {
      const result = problem("INCOMPATIBLE_VERSION", `Plugin ${manifest.id} requires sdkMajor 1`);
      if (!result.ok) status("failed", result.problem);
      return;
    }
    const missing = manifest.requires.find((cap) => !session.capabilities.includes(cap));
    if (missing !== undefined) {
      const result = problem("UNAVAILABLE", `Plugin ${manifest.id} requires capability ${missing}`);
      if (!result.ok) status("inactive", result.problem);
      return;
    }
    let regFailure: Problem | undefined;
    const scoped = createPluginRegistry(
      manifest,
      shapes,
      tools,
      commands,
      rules,
      (failure) => {
        regFailure ??= failure;
      },
      onToolRemoved,
    );
    let activated: Result<Cleanup>;
    try {
      activated = plugin.activate(scoped.registry);
    } catch (error) {
      activated = problem(
        "VALIDATION",
        `Plugin ${manifest.id} activation threw: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (!activated.ok || regFailure !== undefined) {
      let failure = !activated.ok ? activated.problem : regFailure;
      try {
        runCleanups([scoped.rollback, ...(activated.ok ? [activated.value] : [])]);
      } catch (error) {
        const result = problem(
          "VALIDATION",
          `Plugin ${manifest.id} activation cleanup failed: ${error instanceof Error ? error.message : String(error)}`,
        );
        if (!result.ok) failure = result.problem;
      }
      status("failed", failure);
      return;
    }
    const cleanup = activated.value;
    let disposed = false;
    activeCleanups.push(() => {
      if (disposed) return;
      disposed = true;
      runCleanups([scoped.rollback, cleanup]);
      onChange?.();
    });
    status("active");
    onChange?.();
  };
  return {
    shapes,
    tools,
    commands,
    rules,
    statuses,
    activateBuiltIn: (plugin, session, onToolRemoved, onChange) => {
      activate(plugin, session, onToolRemoved, false, onChange);
    },
    activateAll: (plugins, session, onToolRemoved, onChange) => {
      for (const plugin of plugins) activate(plugin, session, onToolRemoved, true, onChange);
    },
    dispose: () => {
      runCleanups(activeCleanups.splice(0));
    },
  };
}

/**
 * Activates each plugin against a rule-collection registry that records only
 * `registerShape` and `registerRules`, then builds a `RuleSet` with `createRuleSet`.
 * Includes the built-in core shapes and rules registered by createEditor.
 * Hosts pass this to an adapter so client and server run the same rules. [draft]
 */
export function collectRuleSet(plugins: readonly Plugin[]): Result<RuleSet> {
  const shapes: ShapeDefinition[] = [...coreShapes];
  const rules: DomainRules[] = [coreRules];
  const shapeTypes = new Set(coreShapes.map((shape) => shape.type));
  const pluginIds = new Set([coreRules.pluginId]);
  const noop: Cleanup = () => undefined;

  for (const plugin of plugins) {
    const { manifest } = plugin;
    if (manifest.sdkMajor !== 1) {
      return problem(
        "INCOMPATIBLE_VERSION",
        `Plugin ${manifest.id} requires sdkMajor 1, got ${String(manifest.sdkMajor)}`,
        [manifest.id],
      );
    }

    const prefix = `${manifest.id}.`;
    let firstFailure: Problem | undefined;
    const fail = (code: Problem["code"], message: string, id: string): Result<Cleanup> => {
      const res = problem(code, message, [id]);
      if (!res.ok) firstFailure ??= res.problem;
      return res;
    };

    const registry: Registry = {
      registerShape(definition) {
        if (!definition.type.startsWith(prefix) || !manifest.shapeTypes.includes(definition.type)) {
          return fail(
            "VALIDATION",
            `Shape ${definition.type} is not declared by manifest ${manifest.id}`,
            definition.type,
          );
        }
        if (shapeTypes.has(definition.type)) {
          return fail("CONFLICT", `Duplicate shape ${definition.type}`, definition.type);
        }
        shapeTypes.add(definition.type);
        shapes.push(definition);
        return { ok: true, value: noop };
      },
      registerTool() {
        return { ok: true, value: noop };
      },
      registerCommand() {
        return { ok: true, value: noop };
      },
      registerRules(domainRules) {
        if (domainRules.pluginId !== manifest.id) {
          return fail(
            "VALIDATION",
            `Rules pluginId ${domainRules.pluginId} does not match manifest ${manifest.id}`,
            domainRules.pluginId,
          );
        }
        if (pluginIds.has(domainRules.pluginId)) {
          return fail("CONFLICT", `Duplicate rules ${domainRules.pluginId}`, domainRules.pluginId);
        }
        pluginIds.add(domainRules.pluginId);
        rules.push(domainRules);
        return { ok: true, value: noop };
      },
    };

    try {
      const activated = plugin.activate(registry);
      if (!activated.ok) return activated;
      activated.value();
    } catch (error) {
      return problem(
        "VALIDATION",
        `Plugin ${manifest.id} rule collection threw: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
    if (firstFailure !== undefined) {
      return { ok: false, problem: firstFailure };
    }
  }

  return createRuleSet({ shapes, rules });
}
