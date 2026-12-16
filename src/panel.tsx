import {
  atom,
  read,
  set,
  plugin,
  Stack,
  Row,
  Heading,
  Badge,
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
const filter = atom("all");
const room = atom("all");
const project = atom("all");
const profiles = atom<Choice[]>("profiles", [], { persist: "plugin" });
const ru = atom("ru", false, { persist: "plugin" });
const tr = (en: string, translated: string) => (read(ru) ? translated : en);
const label = (c: Choice) => [c.agent, c.model, c.effort].filter(Boolean).join(" · ");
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
const options = (values: string[]) =>
  [...new Set(values)].map((value) => ({ value, label: value }));
function changeFilter() {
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
  try {
    const data = await plugin.request("fleet.models", { agent });
    if (read(target).agent === agent) set(models, data);
  } catch {
    set(error, tr("Model list unavailable", "Список моделей недоступен"));
  }
}
async function apply() {
  const changes = read(preview);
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
function name(c: Chat) {
  return (
    [c.project, c.name].filter(Boolean).join(" · ") +
    " · " +
    (c.room || (c.scope === "side" ? state(c.scope) + " " + c.id.slice(-8) : state(c.scope)))
  );
}
export default function Panel() {
  const data = read(fleet),
    t = read(target),
    ids = read(chosen),
    list = read(models),
    lock = read(busy),
    plan = read(preview);
  const all = data?.chats || [];
  const rows = all.filter(
    (c) =>
      (read(filter) === "all" || c.scope === read(filter)) &&
      (read(room) === "all" || c.room === read(room)) &&
      (read(project) === "all" || c.project === read(project)),
  );
  const roles = rows.filter((c) => ids.includes(c.id));
  const plans = roles.map((before) => ({ before, target: t }));
  const available = data?.agents.filter((a) => a.supported) || [];
  const effort = list.find((m) => m.id === t.model)?.efforts || [];
  return (
    <Stack gap="md">
      <Row justify="between">
        <Heading>Fleet Switcher</Heading>
        <Button variant="ghost" onPress={() => set(ru, !read(ru))}>
          {read(ru) ? "EN" : "RU"}
        </Button>
      </Row>
      <Row>
        <Button disabled={lock} onPress={refresh}>
          {tr("Refresh fleet", "Обновить список")}
        </Button>
        <Badge>{lock ? "…" : String(roles.length) + " / " + String(all.length)}</Badge>
      </Row>
      {!data && !read(error) && (
        <Text>
          {tr(
            "Select individual chats or a whole team. Preview changes before confirming.",
            "Выберите отдельные чаты или команду. Проверьте изменения перед подтверждением.",
          )}
        </Text>
      )}
      {read(error) && <Text>{read(error)}</Text>}
      {data && !data.writable && (
        <Text>
          {tr(
            "Preview only. Host lacks chat switching.",
            "Только просмотр. В этой версии Orca нет команды переключения.",
          )}
        </Text>
      )}
      {data && (
        <Stack gap="sm">
          <Text>
            {tr(
              "Next new message only. Retry stays with the original agent.",
              "Для нового сообщения. Повтор прерванного запроса останется у старого агента.",
            )}
          </Text>
          {read(profiles).map((pr) => (
            <Row key={label(pr)}>
              <Button
                disabled={lock || !available.some((a) => a.id === pr.agent)}
                onPress={() => pick(pr.agent, pr)}
              >
                {label(pr)}
              </Button>
              <Button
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
          <Select
            label={tr("Project", "Проект")}
            value={read(project)}
            options={options(["all", ...all.map((c) => c.project || "").filter(Boolean)])}
            onChange={(v) => {
              set(project, v);
              changeFilter();
            }}
          />
          <Select
            label={tr("Chat type", "Тип чата")}
            value={read(filter)}
            options={["all", "home", "group", "side"].map((value) => ({
              value,
              label: state(value),
            }))}
            onChange={(v) => {
              set(filter, v);
              set(room, "all");
              changeFilter();
            }}
          />
          {read(filter) === "group" && (
            <Select
              label={tr("Room", "Группа")}
              value={read(room)}
              options={options(["all", ...all.map((c) => c.room || "").filter(Boolean)])}
              onChange={(v) => {
                set(room, v);
                changeFilter();
              }}
            />
          )}
          <Select
            label={tr("Switch to", "Переключить на")}
            options={available.map((a) => ({ label: a.name, value: a.id }))}
            value={t.agent}
            onChange={(agent) => pick(agent)}
          />
          {list.length > 0 && (
            <Select
              label={tr("Model", "Модель")}
              value={t.model || ""}
              options={[
                { value: "", label: tr("Provider default", "По умолчанию") },
                ...options(list.map((m) => m.id)),
              ]}
              onChange={(model) => {
                set(target, { agent: t.agent, model });
                set(preview, []);
              }}
            />
          )}
          {effort.length > 0 && (
            <Select
              label={tr("Effort", "Рассуждения")}
              value={t.effort || ""}
              options={[{ value: "", label: tr("Default", "По умолчанию") }, ...options(effort)]}
              onChange={(e) => {
                set(target, { ...t, effort: e });
                set(preview, []);
              }}
            />
          )}
          {t.agent && !read(profiles).some((p) => label(p) === label(t)) && (
            <Button variant="ghost" onPress={() => set(profiles, [...read(profiles), t])}>
              {tr("Save preset", "Сохранить профиль")}
            </Button>
          )}
          <Button
            variant="ghost"
            onPress={() => {
              set(chosen, ids.length === rows.length ? [] : rows.map((c) => c.id));
              set(preview, []);
            }}
          >
            {tr("Toggle all visible", "Выбрать или снять все видимые")}
          </Button>
          {rows.map((c) => (
            <Checkbox
              key={c.id}
              label={name(c)}
              description={
                (c.active && c.active !== c.current.agent ? c.active + " → " : "") +
                label(c.current) +
                " · " +
                state(c.state)
              }
              checked={ids.includes(c.id)}
              onChange={(on) => {
                set(chosen, on ? [...ids, c.id] : ids.filter((id) => id !== c.id));
                set(preview, []);
              }}
            />
          ))}
          <Button disabled={lock || !roles.length || !t.agent} onPress={() => set(preview, plans)}>
            {tr("Preview", "Предпросмотр")}
          </Button>
          {read(undo).length > 0 && (
            <Button disabled={lock} onPress={() => set(preview, read(undo))}>
              {tr("Preview reversal", "Просмотр возврата")}
            </Button>
          )}
          {plan.length > 0 && (
            <Card title={tr("Confirm changes", "Подтверждение")}>
              <Text>
                {tr(
                  "The new provider may receive conversation history. Home also affects new chats and automations.",
                  "Новый провайдер может получить историю. Главный чат также меняет выбор для новых чатов и автоматизаций.",
                )}
              </Text>
              {plan.map((p) => (
                <Text key={p.before.id}>
                  {name(p.before) +
                    " · " +
                    label(p.before.current) +
                    " → " +
                    label(p.target) +
                    " " +
                    state(validate(data, p) || "")}
                </Text>
              ))}
              <Row>
                <Button disabled={lock || !plan.some((p) => !validate(data, p))} onPress={apply}>
                  {tr("Confirm", "Подтвердить")}
                </Button>
                <Button variant="ghost" onPress={() => set(preview, [])}>
                  {tr("Cancel", "Отмена")}
                </Button>
              </Row>
            </Card>
          )}
        </Stack>
      )}
      {read(result).some((r) => r.status === "unknown") && (
        <Text>
          {tr(
            "Batch stopped. Check state before retrying.",
            "Остановлено. Проверьте состояние перед повтором.",
          )}
        </Text>
      )}
      {read(result).map((r) => (
        <Text key={r.id}>
          {(all.filter((c) => c.id === r.id).map(name)[0] || r.id) + " · " + state(r.status)}
        </Text>
      ))}
    </Stack>
  );
}
