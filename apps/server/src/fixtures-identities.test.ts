import { expect, it } from "vitest";
import { DEMO_IDENTITIES } from "./auth.ts";

it("B-01: the service seed provides Ian, Yuki, a viewer and a commenter", () => {
  expect(DEMO_IDENTITIES.map(({ id, name, role }) => ({ id, name, role }))).toEqual([
    { id: "ian", name: "Ian", role: "editor" },
    { id: "yuki", name: "Yuki", role: "editor" },
    { id: "viewer", name: "Vera", role: "viewer" },
    { id: "commenter", name: "Cora", role: "commenter" },
  ]);
});
