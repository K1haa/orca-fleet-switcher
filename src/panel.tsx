import {
  atom,
  read,
  set,
  plugin,
  Stack,
  Row,
  Badge,
  Separator,
  Button,
  Checkbox,
  Text,
  Select,
  Card,
} from "orca";
import type { Change, Fleet, Outcome, Model, Choice, Chat } from "./protocol";
import { reverse, validate } from "./plan";

const fleet = atom<Fleet | null>(null);
const target = atom<Choice>({ agent: "" });
const models = atom<Model[]>([]);
const chosen = atom<string[]>([]);
const preview = atom<Change[]>([]);
const undo = atom<Change[]>([]);
const result = atom<Outcome[]>([]);
const busy = atom(false);
const error = atom("");
const filter = atom("bots");

const project = atom("all");
const profiles = atom<Choice[]>("profiles", [], { persist: "plugin" });
const ru = atom("fleetRussian", true, { persist: "plugin" });
const tr = (en: string, translated: string) => (read(ru) ? translated : en);
const effortTitle = (v: string) =>
  read(ru)
    ? (
        {
          minimal: "Минимальный",
          low: "Низкий",
          medium: "Средний",
          high: "Высокий",
          xhigh: "Очень высокий",
          max: "Максимальный",
        } as Record<string, string>
      )[v] || v
    : v;
const label = (c: Choice) =>
  [agentName(c.agent), c.model, c.effort && effortTitle(c.effort)].filter(Boolean).join(" · ");
function state(value: string) {
  const labels: Record<string, string> = {
    idle: "свободен",
    busy: "занят",
    unknown: "неизвестно",
    failed: "отказ",
    unsupported: "недоступно",
    unchanged: "без изменений",
    stale: "обновите список",
    applied: "выбор сохранён",
    home: "основной",
    side: "личный",
    group: "группа",
    all: "все",
  };
  return tr(value === "applied" ? "staged" : value, labels[value] || value);
}

function changeFilter() {
  set(individual, "");
  set(chosen, []);
  set(preview, []);
}
async function refresh() {
  set(busy, true);
  set(error, "");
  changeFilter();
  try {
    set(fleet, await plugin.request("fleet.list"));
  } catch {
    set(fleet, null);
    set(
      error,
      tr(
        "Local CLI unavailable. Requires bot chats targets and stage.",
        "Нужна локальная Orca с командами bot chats targets и stage.",
      ),
    );
  } finally {
    set(busy, false);
  }
}
plugin.on("fleet.refresh", () => {
  if (!read(busy)) void refresh();
});
async function pick(agent: string, profile?: Choice) {
  set(target, profile || { agent });
  set(models, []);
  set(preview, []);
  set(error, "");
  try {
    const data = await plugin.request("fleet.models", { agent });
    if (read(target).agent === agent) set(models, data);
  } catch {
    set(error, tr("Model list unavailable", "Список моделей недоступен"));
  }
}
async function apply(changes: Change[]) {
  if (read(busy) || !changes.length || !read(fleet)?.writable) return;
  set(busy, true);
  set(preview, []);
  set(undo, []);
  set(result, []);
  try {
    const rows = await plugin.request("fleet.apply", { changes }, { timeoutMs: 120000 });
    set(result, rows);
    set(undo, reverse(changes, rows));
    await refresh();
  } catch {
    set(fleet, null);
    set(
      error,
      tr(
        "Outcome unknown. Refresh before retrying.",
        "Результат неизвестен. Обновите список перед повтором.",
      ),
    );
  } finally {
    set(busy, false);
  }
}
export function setup() {
  void refresh();
}
const fallback = "__provider_default__";
const individual = atom("");
const titles: Record<string, string> = {
  codex: "Codex",
  opencode: "OpenCode",
  cursor: "Cursor",
  kimi: "Kimi",
  pi: "Pi",
};
const agentName = (value: string) => titles[value] || value;
function where(c: Chat, all: Chat[]) {
  if (c.scope === "group")
    return (
      c.roomName ||
      tr("Room ", "Группа ") +
        ([...new Set(all.filter((r) => r.scope === "group").map((r) => r.room))].indexOf(c.room) +
          1)
    );
  if (c.scope === "side")
    return (
      tr("Chat ", "Чат ") +
      (all.filter((r) => r.bot === c.bot && r.scope === "side").findIndex((r) => r.id === c.id) + 1)
    );
  return tr("Home", "Основной чат");
}
function name(c: Chat) {
  return c.name + " · " + where(c, read(fleet)?.chats || []);
}
function one(c: Chat) {
  set(result, []);
  set(chosen, [c.id]);
  set(individual, c.id);
  set(preview, []);
  set(target, { agent: "" });
  set(models, []);
}
function switchOptions(values: string[], isEffort = false) {
  return [
    { value: fallback, label: tr("Default", "По умолчанию") },
    ...[...new Set(values)]
      .filter((v) => v && v !== fallback)
      .map((value) => ({ value, label: isEffort ? effortTitle(value) : value })),
  ];
}
export default function Panel() {
  const data = read(fleet),
    t = read(target),
    ids = read(chosen),
    lock = read(busy),
    plan = read(preview),
    list = read(models);
  const all = data?.chats || [];
  const projects = [...new Set(all.map((c) => c.project || "unbound"))];
  const mode = read(filter),
    whole = mode === "bots";
  const rows = all.filter(
    (c) =>
      (whole ? c.scope === "home" : mode === "all" || c.scope === mode) &&
      (read(project) === "all" || (c.project || "unbound") === read(project)),
  );
  const free = (c: Chat) =>
    whole
      ? !!c.botRevision && all.every((r) => r.bot !== c.bot || r.state === "idle")
      : c.state === "idle";
  const eligible = rows.filter(free),
    selected = eligible.filter((c) => ids.includes(c.id));
  const changes = selected.map((before) =>
    whole ? { before, target: t, wholeBot: true } : { before, target: t },
  );
  const valid = data && t.agent ? changes.filter((c) => !validate(data, c)) : [];
  const available = (data?.agents || []).filter((a) => a.supported);
  const effort = list.find((m) => m.id === t.model)?.efforts || [];
  function edit(next: string[]) {
    set(chosen, next);
    set(preview, []);
    set(individual, "");
    set(result, []);
  }
  const picker = (
    <Stack gap="sm">
      <Select
        label={tr("Switch to", "Провайдер")}
        disabled={lock}
        placeholder={tr("Choose agent", "Выберите агента")}
        value={t.agent}
        options={available.map((a) => ({ value: a.id, label: agentName(a.id) }))}
        onChange={(v) => pick(v)}
      />
      {whole && t.agent && selected.some((bot) =>
        all.some((c) => c.bot === bot.bot && (c.current.agent === t.agent || c.active === t.agent)),
      ) && (
        <Text muted>
          {tr(
            "Chats already on this provider keep their settings. Change those in the chat picker.",
            "Чаты на этом провайдере сохранят настройки. Изменить их можно в самом чате.",
          )}
        </Text>
      )}
      {list.length > 0 && (
        <Select
          label={tr("Model", "Модель")}
          disabled={lock}
          value={t.model || fallback}
          options={switchOptions(list.map((m) => m.id))}
          onChange={(v) => {
            set(target, v === fallback ? { agent: t.agent } : { agent: t.agent, model: v });
            set(preview, []);
          }}
        />
      )}
      {effort.length > 0 && (
        <Select
          label={tr("Effort", "Рассуждения")}
          disabled={lock}
          value={t.effort || fallback}
          options={switchOptions(effort, true)}
          onChange={(v) => {
            set(target, { ...t, effort: v === fallback ? undefined : v });
            set(preview, []);
          }}
        />
      )}
      {read(profiles).map((pr) => (
        <Row key={label(pr)}>
          <Button
            size="sm"
            disabled={lock || !available.some((a) => a.id === pr.agent)}
            onPress={() => pick(pr.agent, pr)}
          >
            {label(pr)}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onPress={() =>
              set(
                profiles,
                read(profiles).filter((x) => label(x) !== label(pr)),
              )
            }
          >
            ×
          </Button>
        </Row>
      ))}
      {t.agent && !read(profiles).some((p) => label(p) === label(t)) && (
        <Button size="sm" variant="ghost" onPress={() => set(profiles, [...read(profiles), t])}>
          {tr("Save preset", "Сохранить профиль")}
        </Button>
      )}
      {t.agent && (
        <Text size="xs" muted>
          {whole
            ? tr(
                "Bot defaults and all open chats. History may be shared.",
                "Настройки и все открытые чаты. Агент может получить историю.",
              )
            : tr(
                "This selection can share chat history.",
                "Агент может получить историю выбранных чатов.",
              )}
        </Text>
      )}
      <Row justify="between">
        <Button variant="ghost" onPress={() => edit([])}>
          {tr("Cancel", "Отмена")}
        </Button>
        <Button variant="solid" disabled={lock || !valid.length} onPress={() => void apply(valid)}>
          {(whole
            ? tr("Switch bots", "Переключить ботов")
            : tr("Switch chats", "Переключить чаты")) +
            " · " +
            valid.length}
        </Button>
      </Row>
    </Stack>
  );
  return (
    <Stack gap="sm">
      <Row justify="between">
        <Row gap="xs">
          <Button
            size="sm"
            variant={whole ? "solid" : "ghost"}
            onPress={() => {
              set(filter, "bots");
              edit([]);
            }}
          >
            {tr("Bots", "Боты")}
          </Button>
          <Button
            size="sm"
            variant={whole ? "ghost" : "solid"}
            onPress={() => {
              set(filter, "all");
              edit([]);
            }}
          >
            {tr("Chats", "Чаты")}
          </Button>
        </Row>
        <Row gap="xs">
          <Button size="sm" variant="ghost" onPress={() => set(ru, !read(ru))}>
            {read(ru) ? "EN" : "RU"}
          </Button>
          <Button size="sm" variant="ghost" disabled={lock} onPress={() => void refresh()}>
            {tr("Refresh", "Обновить")}
          </Button>
        </Row>
      </Row>
      {read(error) && <Text tone="danger">{read(error)}</Text>}
      {projects.length > 1 && (
        <Select
          label={tr("Project", "Проект")}
          value={read(project)}
          options={[
            { value: "all", label: tr("All projects", "Все проекты") },
            ...projects.map((value, i) => ({
              value,
              label:
                all.find((c) => c.project === value)?.projectName ||
                tr("Project ", "Проект ") + (i + 1),
            })),
          ]}
          onChange={(v) => {
            set(project, v);
            edit([]);
          }}
        />
      )}
      {!whole && (
        <Select
          label={tr("Chat type", "Тип чата")}
          value={mode}
          options={["all", "home", "side", "group"].map((value) => ({
            value,
            label: state(value),
          }))}
          onChange={(v) => {
            set(filter, v);
            edit([]);
          }}
        />
      )}
      {data && !rows.length && <Text muted>{tr("No open chats", "Нет открытых чатов")}</Text>}
      {rows.length > 0 && (
        <Row justify="between">
          <Checkbox
            label={
              whole
                ? tr("All idle bots", "Все свободные боты")
                : tr("All available chats", "Все свободные чаты")
            }
            checked={!!selected.length && selected.length === eligible.length}
            disabled={lock || !eligible.length}
            onChange={(v) => edit(v ? eligible.map((c) => c.id) : [])}
          />
          <Text muted size="xs">
            {selected.length + " / " + rows.length}
          </Text>
        </Row>
      )}
      {selected.length > 0 && !read(individual) && <Card>{picker}</Card>}
      {rows.map((c) => {
        const d = whole ? c.defaults || c.current : c.current;
        const mixed = whole && all.some((r) => r.bot === c.bot && r.current.agent !== d.agent);
        const open = read(individual) === c.id;
        return (
          <Stack key={c.id} gap="sm">
            <Separator />
            <Row justify="between" gap="sm">
              <Row gap="xs">
                <Text botAvatarId={c.bot}>{""}</Text>
                <Stack gap="xs">
                  <Checkbox
                    label={whole ? c.name : c.name + " · " + where(c, all)}
                    disabled={lock || !free(c)}
                    checked={ids.includes(c.id)}
                    onChange={(v) => edit(v ? [...ids, c.id] : ids.filter((a) => a !== c.id))}
                  />
                  <Text size="xs" muted truncate>
                    {[
                      agentName(d.agent),
                      d.model?.split("/").pop(),
                      d.effort && effortTitle(d.effort),
                    ]
                      .filter(Boolean)
                      .join(" · ")}
                  </Text>
                </Stack>
              </Row>
              {!free(c) ? (
                <Badge tone="warning">
                  {state(
                    !c.botRevision && whole
                      ? "unsupported"
                      : c.state === "unknown"
                        ? "unknown"
                        : "busy",
                  )}
                </Badge>
              ) : (
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={lock || !free(c)}
                  onPress={() => (open ? edit([]) : one(c))}
                >
                  {open ? tr("Close", "Скрыть") : tr("Change", "Сменить")}
                </Button>
              )}
            </Row>
            {mixed && (
              <Text size="xs" tone="warning">
                {tr("In chats · ", "В чатах · ") +
                  [
                    ...new Set(
                      all
                        .filter((r) => r.bot === c.bot && r.current.agent !== d.agent)
                        .map((r) => agentName(r.current.agent)),
                    ),
                  ].join(", ")}
              </Text>
            )}
            {open && picker}
          </Stack>
        );
      })}
      {read(undo).length > 0 && (
        <Button variant="ghost" disabled={lock} onPress={() => set(preview, read(undo))}>
          {tr("Review reversal", "Вернуть прошлый выбор")}
        </Button>
      )}
      {plan.length > 0 && (
        <Card>
          {plan.map((p) => (
            <Text key={p.before.id}>{name(p.before) + " → " + label(p.target)}</Text>
          ))}
          <Row>
            <Button disabled={lock} onPress={() => void apply(plan)}>
              {tr("Confirm", "Подтвердить")}
            </Button>
            <Button onPress={() => set(preview, [])}>{tr("Cancel", "Отмена")}</Button>
          </Row>
        </Card>
      )}
      {read(result).map((r) => (
        <Text key={r.id} tone={r.status === "applied" && !r.retainedOptions ? "success" : "warning"}>
          {(all.find((c) => c.id === r.id)?.name || tr("Chat", "Чат")) + " · " + state(r.status)}
          {r.retainedOptions
            ? tr(" · Chats keeping their model or effort: ", " · Чатов с прежней моделью или уровнем рассуждений: ") + r.retainedOptions
            : ""}
        </Text>
      ))}
    </Stack>
  );
}
