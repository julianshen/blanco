import { useState, useSyncExternalStore, type ReactNode } from "react";
import { color, size, type as typography } from "@blanco/theme";
import { usePhoneLayout } from "./phone-layout";
import { useBoardContext } from "./board-provider";
import type { StagePresenceMember } from "@blanco/konva";

const vacant: readonly StagePresenceMember[] = Object.freeze([]);
const readVacant = (): readonly StagePresenceMember[] => vacant;
const subscribeVacant = (): (() => void) => () => undefined;
const readNoFollow = (): undefined => undefined;

export function FollowingFrame(): ReactNode {
  const { presence } = useBoardContext();
  const following = useSyncExternalStore(
    presence?.subscribeFollow ?? subscribeVacant,
    presence?.readFollow ?? readNoFollow,
    readNoFollow,
  );
  return following ? (
    <div
      aria-hidden="true"
      style={{
        position: "absolute",
        inset: 0,
        pointerEvents: "none",
        border: `${String(size.space["1"] / 2)}px solid ${color[following.color]}`,
      }}
    />
  ) : null;
}

export function PresenceAvatars(): ReactNode {
  const { presence } = useBoardContext();
  const members = useSyncExternalStore(
    presence?.subscribe ?? subscribeVacant,
    presence?.read ?? readVacant,
    readVacant,
  );
  const following = useSyncExternalStore(
    presence?.subscribeFollow ?? subscribeVacant,
    presence?.readFollow ?? readNoFollow,
    readNoFollow,
  );
  const phone = usePhoneLayout();
  const [selected, select] = useState<string>();
  if (!members.length) return null;
  const cap = phone ? 2 : 4;
  const visible = members.slice(0, cap);
  const active = visible.find((member) => member.actorId === selected);
  const target = phone ? size["target.min"] : size["target.desktop"];
  return (
    <div
      style={{ display: "flex", alignItems: "center", gap: size.space["1"], position: "relative" }}
    >
      {visible.map((member) => (
        <button
          key={member.actorId}
          type="button"
          title={member.name}
          aria-label={member.name}
          aria-expanded={member.actorId === active?.actorId}
          data-blanco-avatar={member.actorId}
          onClick={() => {
            select(active?.actorId === member.actorId ? undefined : member.actorId);
          }}
          style={{
            display: "grid",
            placeItems: "center",
            width: target,
            minWidth: target,
            minHeight: target,
            padding: 0,
            border: 0,
            borderRadius: size.radius.pill,
            background: color[member.color],
            color: color["text.onPrimary"],
            fontSize: typography.bodyStrong.size,
            fontWeight: typography.bodyStrong.weight,
          }}
        >
          {Array.from(member.name)[0]}
        </button>
      ))}
      {members.length > cap && (
        <span
          data-blanco-presence-overflow=""
          style={{ color: color["text.secondary"], fontSize: typography.tooltip.size }}
        >{`+${String(members.length - cap)}`}</span>
      )}
      {following && (
        <div style={{ color: color["text.primary"], display: "flex", alignItems: "center" }}>
          <span>Following {following.name}</span>
          <button
            type="button"
            style={{ minHeight: target, minWidth: target }}
            onClick={() => {
              presence?.stopFollowing();
            }}
          >
            Stop
          </button>
        </div>
      )}
      {active && (
        <div
          style={{
            position: "absolute",
            insetInlineEnd: 0,
            top: "100%",
            zIndex: 1,
            whiteSpace: "nowrap",
            padding: size.space["2"],
            color: color["text.primary"],
            background: color["surface.panel"],
            border: `${String(size.space["1"] / 4)}px solid ${color["border.strong"]}`,
            borderRadius: size.radius.sm,
          }}
        >
          {active.name} · {active.value.device}
          {active.value.view && active.actorId !== following?.actorId && (
            <button
              type="button"
              style={{ minHeight: target, minWidth: target }}
              onClick={() => {
                presence?.follow(active.actorId);
                select(undefined);
              }}
            >
              Follow
            </button>
          )}
        </div>
      )}
    </div>
  );
}
