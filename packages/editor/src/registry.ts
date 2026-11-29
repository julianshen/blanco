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
  ShapePainter,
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
  readonly painters: ReadonlyMap<string, ShapePainter>;
  readonly tools: ReadonlyMap<string, ToolDefinition>;
  readonly commands: ReadonlyMap<string, CommandDefinition>;
  readonly rules: ReadonlyMap<string, DomainRules>;
  readonly statuses: readonly PluginStatus[];
  activateBuiltIn(
    plugin: Plugin,
    session: Session,
    onToolRemoved: (toolId: string) => void,
    onChange?: (removedCommandId?: string) => void,
  ): void;
  activateAll(
    plugins: readonly Plugin[],
    session: Session,
    onToolRemoved: (toolId: string) => void,
    onChange?: (removedCommandId?: string) => void,
  ): void;
  dispose(): void;
}

function createPluginRegistry(
  manifest: Manifest,
  shapes: Map<string, ShapeDefinition>,
  painters: Map<string, ShapePainter>,
  tools: Map<string, ToolDefinition>,
  commands: Map<string, CommandDefinition>,
  rules: Map<string, DomainRules>,
  onFailure: (p: Problem) => void,
  onToolRemoved: (toolId: string) => void,
  onChange?: (removedCommandId?: string) => void,
): { readonly registry: Registry; readonly seal: () => void; readonly rollback: () => void } {
  const cleanups: Cleanup[] = [];
  const prefix = `${manifest.id}.`;
  let closed = false;
  const ownedShapes = new Set<string>();
  const painterCleanups = new Map<string, Cleanup>();
  const unavailable = () => problem("UNAVAILABLE", `Plugin ${manifest.id} is no longer active`);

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
      if (closed) return unavailable();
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
      ownedShapes.add(definition.type);
      onChange?.();
      return {
        ok: true,
        value: track(() => {
          painterCleanups.get(definition.type)?.();
          ownedShapes.delete(definition.type);
          shapes.delete(definition.type);
          onChange?.();
        }),
      };
    },

    registerTool(definition) {
      if (closed) return unavailable();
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
      if (closed) return unavailable();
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
      onChange?.();
      return {
        ok: true,
        value: track(() => {
          commands.delete(definition.id);
          onChange?.(definition.id);
        }),
      };
    },

    registerRules(domainRules) {
      if (closed) return unavailable();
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
      onChange?.();
      return {
        ok: true,
        value: track(() => {
          rules.delete(domainRules.pluginId);
          onChange?.();
        }),
      };
    },

    registerPainter(type, painter) {
      if (closed) return unavailable();
      if (!type.startsWith(prefix) || !manifest.shapeTypes.includes(type)) {
        return fail("VALIDATION", `Painter ${type} is not declared by manifest ${manifest.id}`, [
          type,
        ]);
      }
      if (painters.has(type)) {
        return fail("CONFLICT", `Duplicate painter ${type}`, [type]);
      }
      if (!ownedShapes.has(type)) {
        return fail("VALIDATION", `Register shape ${type} before its painter`, [type]);
      }
      painters.set(type, painter);
      onChange?.();
      const remove = track(() => {
        painterCleanups.delete(type);
        painters.delete(type);
        onChange?.();
      });
      painterCleanups.set(type, remove);
      return { ok: true, value: remove };
    },
  };

  return {
    registry,
    seal: () => {
      closed = true;
    },
    rollback: () => {
      runCleanups(cleanups.splice(0));
    },
  };
}

/** Creates an isolated registry for one editor instance. [draft] */
export function createEditorRegistry(): EditorRegistry {
  const shapes = new Map<string, ShapeDefinition>();
  const painters = new Map<string, ShapePainter>();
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
    onChange?: (removedCommandId?: string) => void,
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
      painters,
      tools,
      commands,
      rules,
      (failure) => {
        regFailure ??= failure;
      },
      onToolRemoved,
      onChange,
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
        scoped.seal();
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
      scoped.seal();
      runCleanups([scoped.rollback, cleanup]);
      onChange?.();
    });
    status("active");
    onChange?.();
  };
  return {
    shapes,
    painters,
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
      registerPainter() {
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
