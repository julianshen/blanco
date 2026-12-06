import { Select } from "@blanco/react";
import type { ReactNode } from "react";
import {
  demoIdentities,
  inviteSecret,
  isDemoIdentity,
  sharedApi,
  sharedLink,
  type DemoIdentity,
  type SharedRoute,
} from "./shared-server-api";
import type { HttpBodies } from "@blanco/model";
import { useEffect, useRef, useState } from "react";

export function IdentityChooser({
  identity,
  disabled,
  onChange,
}: {
  readonly identity: DemoIdentity | "";
  readonly disabled: boolean;
  readonly onChange: (identity: DemoIdentity) => void;
}): ReactNode {
  return (
    <label>
      Demo identity
      <Select
        value={identity}
        disabled={disabled}
        required
        onChange={(event) => {
          const value = event.currentTarget.value;
          if (isDemoIdentity(value)) onChange(value);
        }}
      >
        <option value="" disabled>
          Choose an identity
        </option>
        {Object.entries(demoIdentities).map(([id, name]) => (
          <option key={id} value={id}>
            {name}
          </option>
        ))}
      </Select>
    </label>
  );
}

export function InviteJoin({
  url,
  route,
}: {
  readonly url: URL;
  readonly route: SharedRoute;
}): ReactNode {
  const [secret, setSecret] = useState(() => inviteSecret(location.hash) ?? "");
  const [identity, setIdentity] = useState<DemoIdentity | "">("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const active = useRef<AbortController | null>(null);
  const redemption = useRef<{ identity: DemoIdentity; key: string } | null>(null);
  useEffect(() => {
    history.replaceState(history.state, "", url.href);
    const abort = (): void => {
      active.current?.abort();
    };
    // Avoid keeping a still-redeemable link in a cached page after navigating away.
    const leave = (): void => {
      abort();
      setSecret("");
    };
    window.addEventListener("pagehide", leave);
    return () => {
      abort();
      window.removeEventListener("pagehide", leave);
    };
  }, [url]);

  async function join(actor: DemoIdentity): Promise<void> {
    const controller = new AbortController();
    active.current = controller;
    setBusy(true);
    setError("");
    if (redemption.current?.identity !== actor)
      redemption.current = { identity: actor, key: crypto.randomUUID() };
    const api = sharedApi(route.origin, actor, controller.signal);
    const auth = await api.signIn();
    const joined = auth.ok
      ? await api.authorized<HttpBodies["redeemInviteResponse"]>("/api/v1/invites/redeem", {
          key: redemption.current.key,
          body: { secret } satisfies HttpBodies["redeemInviteRequest"],
        })
      : auth;
    if (controller.signal.aborted) return;
    if (joined.ok) {
      setSecret("");
      location.replace(sharedLink(url, actor, joined.value.boardId));
      return;
    }
    setBusy(false);
    if (joined.problem.code === "CONFLICT") {
      setError(
        "This identity already has access. Choose another identity or open the board from its board link.",
      );
    } else if (joined.problem.code === "NOT_FOUND" || joined.problem.code === "VALIDATION") {
      setSecret("");
    } else {
      setError("Could not join the board. You can try again.");
    }
  }

  return (
    <main className="demo-shared-launch">
      <h1>Join shared board</h1>
      {secret && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (identity && !busy) void join(identity);
          }}
        >
          <IdentityChooser identity={identity} disabled={busy} onChange={setIdentity} />
          <button type="submit" disabled={busy || !identity}>
            Join board
          </button>
          {busy && <p role="status">Joining…</p>}
        </form>
      )}
      {(error || !secret) && (
        <p role="alert">
          {error || "This link no longer works. Ask the board owner for a new link."}
        </p>
      )}
      <a href={url.pathname}>Your boards</a>
    </main>
  );
}
