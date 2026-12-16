import { assert, mockHost, mount, test } from "orca/testing";
import * as panel from "./panel";

test("reading a fleet never sends a change", async () => {
  let mutations = 0;
  const host = mockHost({
    requests: {
      "fleet.list": () => ({ agents: [], chats: [], writable: false }),
      "fleet.apply": () => {
        mutations++;
        return [];
      },
    },
  });
  const view = await mount(panel, { host });
  await view.press({ text: "Refresh fleet" });
  assert.equal(mutations, 0);
  assert.equal(view.errors.length, 0);
});

test("preview and cancel keep every chat intact, confirm sends only the chosen room", async () => {
  const changes: string[] = [];
  const chat = {
    id: "home",
    bot: "qa",
    name: "QA",
    scope: "home" as const,
    state: "idle" as const,
    current: { agent: "codex" },
    revision: "v1",
  };
  const room = { ...chat, id: "room", scope: "group" as const, room: "Sample" };
  const host = mockHost({
    requests: {
      "fleet.list": () => ({
        agents: [{ id: "kimi", name: "Kimi", supported: true }],
        chats: [chat, room],
        writable: true,
      }),
      "fleet.models": () => [],
      "fleet.apply": (input) => {
        changes.push(...input.changes.map((c) => c.before.id));
        return [
          {
            id: "room",
            status: "applied",
            after: { ...room, current: { agent: "kimi" }, revision: "v2" },
          },
        ];
      },
    },
  });
  const view = await mount(panel, { host });
  await view.press({ text: "Refresh fleet" });
  await view.select({ label: "Chat type" }, "group");
  await view.select({ label: "Switch to" }, "kimi");
  await view.press({ text: "Toggle all visible" });
  await view.press({ text: "Preview" });
  await view.press({ text: "Cancel" });
  assert.deepEqual(changes, []);
  await view.press({ text: "Preview" });
  await view.press({ text: "Confirm" });
  assert.deepEqual(changes, ["room"]);
  assert.equal(view.errors.length, 0);
});
