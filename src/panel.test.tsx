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
  await view.press({ text: "Обновить" });
  await view.press({ text: "Чаты" });
  assert.equal(mutations, 0);
  assert.equal(view.errors.length, 0);
});

test("filtering selects only the chosen room and switching requires a click", async () => {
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
  await view.press({ text: "Обновить" });
  await view.press({ text: "Чаты" });
  await view.select({ label: "Тип чата" }, "group");
  await view.toggle({ label: "Все свободные чаты" });
  await view.select({ label: "Провайдер" }, "kimi");
  assert.deepEqual(changes, []);
  await view.press({ text: "Переключить чаты · 1" });
  assert.deepEqual(changes, ["room"]);
  assert.equal(view.errors.length, 0);
});
test("individual Cursor selection keeps model and effort and skips other bots", async () => {
  const chat = {
    bot: "a",
    id: "h",
    name: "QA",
    scope: "home" as const,
    current: { agent: "codex" },
    state: "idle" as const,
    revision: "rev",
  };
  const applied: unknown[] = [];
  const host = mockHost({
    requests: {
      "fleet.list": () => ({
        agents: [{ id: "cursor", name: "Cursor", supported: true }],
        chats: [chat, { ...chat, bot: "b", name: "Dev", id: "other", state: "busy" as const }],
        writable: true,
      }),
      "fleet.models": () => [
        { id: "default", efforts: [] },
        { id: "model", efforts: ["low"] },
      ],
      "fleet.apply": ({ changes }) => {
        applied.push(...changes);
        return [];
      },
    },
  });
  const view = await mount(panel, { host });
  await view.press({ text: "Обновить" });
  await view.press({ text: "Чаты" });
  await view.toggle({ label: "QA · Основной чат" });
  await view.select({ label: "Провайдер" }, "cursor");
  await view.select({ label: "Модель" }, "model");
  await view.select({ label: "Рассуждения" }, "low");
  await view.press({ text: "Переключить чаты · 1" });
  assert.deepEqual(applied, [
    { before: chat, target: { agent: "cursor", model: "model", effort: "low" } },
  ]);
});

test("bot mode submits one home per bot even when it has a group chat", async () => {
  const home = {
    bot: "a",
    id: "home",
    scope: "home" as const,
    name: "QA",
    revision: "rev",
    botRevision: "groupRev",
    state: "idle" as const,
    current: { agent: "kimi" },
    defaults: { agent: "codex" },
  };
  const applied: unknown[] = [];
  const host = mockHost({
    requests: {
      "fleet.list": () => ({
        chats: [home, { ...home, scope: "group", room: "room", id: "member" }],
        agents: [{ id: "kimi", name: "Kimi", supported: true }],
        writable: true,
      }),
      "fleet.models": () => [],
      "fleet.apply": ({ changes }) => {
        applied.push(...changes);
        return [];
      },
    },
  });
  const view = await mount(panel, { host });
  await view.press({ text: "Обновить" });
  await view.toggle({ label: "Все свободные боты" });
  await view.select({ label: "Провайдер" }, "kimi");
  await view.press({ text: "Переключить ботов · 1" });
  assert.deepEqual(applied, [{ before: home, wholeBot: true, target: { agent: "kimi" } }]);
});
