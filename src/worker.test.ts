import { assert, test } from "orca/testing";
import { applyBatch, reverse, validate } from "./plan";
import type { Chat, Change, Fleet } from "./protocol";

const home: Chat = {
  id: "1",
  bot: "a",
  name: "A",
  scope: "home",
  current: { agent: "a" },
  state: "idle",
  revision: "1",
};
const room: Chat = { ...home, id: "2", scope: "group", room: "room" };
const fleet: Fleet = {
  chats: [home, room],
  agents: ["a", "b"].map((id) => ({ id, name: id, supported: true })),
  writable: true,
};
const plan = (before: Chat): Change => ({ before, target: { agent: "b" } });

test("changes only the selected member and reverses the accepted revision", async () => {
  const after: Chat = { ...room, current: { agent: "b" }, revision: "2" };
  const changes = [plan(room), plan(room)];
  const result = await applyBatch(
    changes,
    async () => fleet,
    async (c) => ({ id: c.before.id, status: "applied", after }),
  );
  assert.equal(result.length, 1);
  assert.deepEqual(reverse(changes, result), [{ before: after, target: room.current }]);
  assert.equal(validate({ ...fleet, chats: [after] }, plan(room)), "unchanged");
});

test("rejects another room, replaced owner, stale revision and unavailable host", () => {
  for (const delta of [{ room: "other" }, { bot: "b" }, { revision: "2" }, { project: "other" }]) {
    assert.equal(validate(fleet, plan({ ...room, ...delta })), "stale");
  }
  assert.equal(validate({ ...fleet, writable: false }, plan(home)), "unsupported");
  assert.equal(validate({ ...fleet, agents: [] }, plan(room)), "unsupported");
});

test("skips active sessions and stops on uncertain delivery", async () => {
  const busy: Chat = { ...room, state: "busy" };
  const result = await applyBatch(
    [plan(room), plan(home), plan({ ...home, id: "3" })],
    async () => ({ ...fleet, chats: [busy, home] }),
    async () => {
      throw Error("disconnected");
    },
  );
  assert.deepEqual(result, [
    { id: "2", status: "busy" },
    { id: "1", status: "unknown" },
  ]);
});

test("bot scope syncs a staged choice, guards group activity and checks the whole revision", () => {
  const staged: Chat = {
    ...home,
    defaults: { agent: "a" },
    current: { agent: "b" },
    botRevision: "bot-1",
  };
  const change = { ...plan(staged), wholeBot: true };
  const snapshot = { ...fleet, chats: [staged, room] };
  assert.equal(validate(snapshot, change), undefined);
  assert.equal(
    validate({ ...snapshot, chats: [staged, { ...room, state: "busy" }] }, change),
    "busy",
  );
  assert.equal(
    validate({ ...snapshot, chats: [{ ...staged, botRevision: "bot-2" }] }, change),
    "stale",
  );
  assert.equal(
    validate({ ...snapshot, chats: [{ ...staged, defaults: { agent: "b" } }] }, change),
    "unchanged",
  );
  assert.equal(validate(snapshot, plan(staged)), "unchanged");
});

test("a retained effort alone does not reapply a completed provider switch", () => {
  const current = { agent: "b", effort: "low" };
  const before = { ...home, defaults: current, current, botRevision: "r" };
  const change = { before, target: { agent: "b", effort: "high" }, wholeBot: true };
  assert.equal(validate({ ...fleet, chats: [before, room] }, change), undefined);
  assert.equal(validate({ ...fleet, chats: [before, { ...room, current }] }, change), "unchanged");
});
