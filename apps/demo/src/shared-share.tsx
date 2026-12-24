import { Input, Select } from "@blanco/react";
import {
  newId,
  ROLES,
  type HttpBodies,
  type InviteDescription,
  type InviteRole,
  type MemberDescription,
  type Role,
} from "@blanco/model";
import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { inviteQr } from "./invite-qr";
import {
  demoIdentities,
  inviteLink,
  isDemoIdentity,
  sharedApi,
  type SharedRoute,
} from "./shared-server-api";

const roleLabels = { owner: "Owner", editor: "Editor", commenter: "Commenter", viewer: "Viewer" };
const inviteRoles = ROLES.filter((role) => role !== "owner");
const expiryOptions = [
  { label: "1 hour", duration: 3_600_000 },
  { label: "24 hours", duration: 86_400_000 },
  { label: "7 days", duration: 604_800_000 },
];

function MemberRow({
  member,
  owner,
  busy,
  onRole,
  onRemove,
}: {
  readonly member: MemberDescription;
  readonly owner: boolean;
  readonly busy: boolean;
  readonly onRole: (role: Role) => void;
  readonly onRemove: () => void;
}): ReactNode {
  const { memberId, role } = member;
  const name = isDemoIdentity(memberId) ? demoIdentities[memberId] : memberId;
  const [selected, setSelected] = useState(role);
  return (
    <li>
      <span>{name}</span>
      {owner ? (
        <div className="demo-share-actions">
          <Select
            data-blanco-pending-text={selected !== role}
            aria-label={`Role for ${name}`}
            value={selected}
            disabled={busy}
            onChange={(event) => {
              const value = ROLES.find((role) => role === event.currentTarget.value);
              if (value) setSelected(value);
            }}
          >
            {ROLES.map((role) => (
              <option key={role} value={role}>
                {roleLabels[role]}
              </option>
            ))}
          </Select>
          <button
            type="button"
            aria-label={`Save role for ${name}`}
            disabled={busy || selected === role}
            onClick={() => {
              onRole(selected);
            }}
          >
            Save role
          </button>
          <button type="button" aria-label={`Remove ${name}`} disabled={busy} onClick={onRemove}>
            Remove
          </button>
        </div>
      ) : (
        <span>{roleLabels[role]}</span>
      )}
    </li>
  );
}

type Api = ReturnType<typeof sharedApi>;

export function ShareDialog({
  url,
  route,
  room,
  role,
  onClose,
}: {
  readonly url: URL;
  readonly route: SharedRoute;
  readonly room: string;
  readonly role: Role;
  readonly onClose: () => void;
}): ReactNode {
  const owner = role === "owner";
  const titleId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const api = useRef<Api | null>(null);
  const boardPath = `/api/v1/boards/${encodeURIComponent(room)}`;
  const [inviteRole, setInviteRole] = useState<InviteRole>("editor");
  const [expiry, setExpiry] = useState(86_400_000);
  const parameters = JSON.stringify([inviteRole, expiry]);
  const [submitted, setSubmitted] = useState(parameters);
  const [generated, setGenerated] = useState<{ id: string; link: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [members, setMembers] = useState<readonly MemberDescription[]>([]);
  const [invites, setInvites] = useState<readonly InviteDescription[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState("");
  const qr = useMemo(() => (generated ? inviteQr(generated.link) : undefined), [generated]);

  useEffect(() => {
    dialog.current?.showModal();
  }, []);

  useEffect(() => {
    const lifetime = new AbortController();
    const closed = (): boolean => lifetime.signal.aborted;
    const client = sharedApi(route.origin, route.identity, lifetime.signal);
    api.current = client;
    const discard = (): void => {
      lifetime.abort();
      setGenerated(null);
      dialog.current?.close();
    };
    window.addEventListener("pagehide", discard);
    void (async () => {
      const signedIn = await client.signIn();
      if (closed()) return;
      if (signedIn.ok) {
        const result = await client.authorized<HttpBodies["listMembersResponse"]>(
          `${boardPath}/members`,
        );
        if (closed()) return;
        if (result.ok) setMembers(result.value.members);
        else setError("Could not load members. Reopen Share to try again.");
        if (owner) {
          const links = await client.authorized<HttpBodies["listInvitesResponse"]>(
            `${boardPath}/invites`,
          );
          if (closed()) return;
          if (links.ok) {
            const now = Date.now();
            setInvites(
              links.value.invites.filter(
                (link) =>
                  link.revokedAt === null && link.useCount < link.maxUses && link.expiresAt > now,
              ),
            );
          } else if (result.ok) setError("Could not load active links. Reopen Share to try again.");
        }
      } else {
        setError("Could not open Share. Reopen it to try again.");
      }
      setBusy(false);
    })();
    return () => {
      lifetime.abort();
      api.current = null;
      window.removeEventListener("pagehide", discard);
    };
  }, [boardPath, owner, route.identity, route.origin]);

  async function run(action: (client: Api) => Promise<void>): Promise<void> {
    if (busy || !api.current) return;
    setBusy(true);
    setError("");
    try {
      await action(api.current);
    } finally {
      setBusy(false);
    }
  }

  async function create(client: Api): Promise<void> {
    setCopied(false);
    setGenerated(null);
    const result = await client.authorized<HttpBodies["createInviteResponse"]>(
      `${boardPath}/invites`,
      {
        key: newId(),
        body: {
          role: inviteRole,
          expiresAt: Date.now() + expiry,
        } satisfies HttpBodies["createInviteRequest"],
      },
    );
    if (!result.ok) {
      setError("Could not create the invite link. Try again.");
      return;
    }
    const { invite, secret } = result.value;
    setSubmitted(parameters);
    setGenerated({ id: invite.inviteId, link: inviteLink(url, secret) });
    setInvites((links) => [...links, invite]);
  }

  async function copy(link: string): Promise<void> {
    setError("");
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
    } catch {
      setError("Could not copy automatically. Select the invite link and copy it.");
    }
  }

  async function revoke(client: Api, id: string): Promise<void> {
    const result = await client.authorized<HttpBodies["revokeInviteResponse"]>(
      `${boardPath}/invites/${encodeURIComponent(id)}`,
      { method: "DELETE" },
    );
    if (!result.ok) {
      setError("Could not revoke the invite link. Reopen Share to check its status.");
      return;
    }
    setInvites((links) => links.filter((link) => link.inviteId !== id));
    setGenerated((previous) => (previous?.id === id ? null : previous));
  }

  async function changeRole(client: Api, memberId: string, next: Role): Promise<void> {
    const result = await client.authorized<HttpBodies["setMemberRoleResponse"]>(
      `${boardPath}/members/${encodeURIComponent(memberId)}`,
      {
        method: "PATCH",
        key: newId(),
        body: { role: next } satisfies HttpBodies["setMemberRoleRequest"],
      },
    );
    if (!result.ok) {
      setError(
        result.problem.code === "RULE_VIOLATION"
          ? "The board needs at least one owner. Make another member an owner first."
          : "Could not change the role. Reopen Share to check the member’s role.",
      );
      return;
    }
    setMembers((current) =>
      current.map((member) => (member.memberId === memberId ? result.value.member : member)),
    );
  }

  async function remove(client: Api, memberId: string): Promise<void> {
    const result = await client.authorized<HttpBodies["removeMemberResponse"]>(
      `${boardPath}/members/${encodeURIComponent(memberId)}`,
      { method: "DELETE", key: newId() },
    );
    if (!result.ok) {
      setError(
        result.problem.code === "RULE_VIOLATION"
          ? "The board needs at least one owner. Make another member an owner first."
          : "Could not remove the member. Reopen Share to check their access.",
      );
      return;
    }
    setMembers((current) => current.filter((member) => member.memberId !== result.value.memberId));
  }

  return (
    <dialog
      className="demo-share-dialog"
      data-blanco-occupied="panel"
      ref={dialog}
      aria-labelledby={titleId}
      onClose={onClose}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || event.nativeEvent.isComposing) return;
        event.preventDefault();
        event.stopPropagation();
        event.currentTarget.close();
      }}
    >
      <div className="demo-share-title">
        <h2 id={titleId}>Share</h2>
        <button
          type="button"
          onClick={() => {
            dialog.current?.close();
          }}
        >
          Close
        </button>
      </div>
      {owner ? (
        <>
          <form
            className="demo-share-actions"
            onSubmit={(event) => {
              event.preventDefault();
              void run(create);
            }}
          >
            <label>
              Invite role
              <Select
                value={inviteRole}
                data-blanco-pending-text={submitted !== parameters || (!!generated && !copied)}
                disabled={busy}
                onChange={(event) => {
                  const value = inviteRoles.find((role) => role === event.currentTarget.value);
                  if (value) setInviteRole(value);
                }}
              >
                {inviteRoles.map((role) => (
                  <option key={role} value={role}>
                    {roleLabels[role]}
                  </option>
                ))}
              </Select>
            </label>
            <label>
              Link expiry
              <Select
                value={expiry}
                disabled={busy}
                onChange={(event) => {
                  setExpiry(Number(event.currentTarget.value));
                }}
              >
                {expiryOptions.map(({ label, duration }) => (
                  <option key={duration} value={duration}>
                    {label}
                  </option>
                ))}
              </Select>
            </label>
            <button type="submit" disabled={busy}>
              Create invite link
            </button>
          </form>
          {generated && (
            <section className="demo-share-result">
              <div className="demo-share-copy">
                <label>
                  Invite link
                  <Input type="text" readOnly value={generated.link} />
                </label>
                <button
                  type="button"
                  onClick={() => {
                    void copy(generated.link);
                  }}
                >
                  Copy link
                </button>
              </div>
              {copied && <output>Link copied</output>}
              {qr ? (
                <svg
                  role="img"
                  aria-label="Invite QR code"
                  viewBox={`0 0 ${String(qr.size)} ${String(qr.size)}`}
                  shapeRendering="crispEdges"
                >
                  <rect width={qr.size} height={qr.size} fill="white" />
                  <path d={qr.path} fill="black" />
                </svg>
              ) : (
                <p>The link is too long for a QR code. Copy the link to share it.</p>
              )}
            </section>
          )}
          {invites.length > 0 && (
            <section>
              <h3>Active invite links</h3>
              <ul>
                {invites.map(({ role, inviteId, expiresAt }) => (
                  <li key={inviteId}>
                    <span>
                      {roleLabels[role]} · {new Date(expiresAt).toLocaleString()}
                    </span>
                    <button
                      type="button"
                      disabled={busy}
                      aria-label={`Revoke link for ${roleLabels[role]}, expires ${new Date(expiresAt).toLocaleString()}`}
                      onClick={() => {
                        void run((client) => revoke(client, inviteId));
                      }}
                    >
                      Revoke link
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      ) : (
        <p>Your role: {roleLabels[role]}</p>
      )}
      <section>
        <h3>Members</h3>
        <ul>
          {members.map((member) => (
            <MemberRow
              member={member}
              key={`${member.memberId}:${member.role}`}
              owner={owner}
              busy={busy}
              onRole={(next) => {
                void run((client) => changeRole(client, member.memberId, next));
              }}
              onRemove={() => {
                void run((client) => remove(client, member.memberId));
              }}
            />
          ))}
        </ul>
      </section>
      {busy && <p role="status">Working…</p>}
      {error && <p role="alert">{error}</p>}
    </dialog>
  );
}
