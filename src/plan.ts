import type { Change, Chat, Choice, Fleet, Outcome } from "./protocol";

function equal(a: Choice, b: Choice) {
  return a.agent === b.agent && a.model === b.model && a.effort === b.effort;
}

export function validate(fleet: Fleet, change: Change): Outcome["status"] | undefined {
  const { before, target } = change;
  const chat = fleet.chats.find((c) => c.id === before.id);
  if (
    !chat ||
    chat.bot !== before.bot ||
    chat.scope !== before.scope ||
    chat.room !== before.room ||
    chat.project !== before.project
  )
    return "stale";
  if (!fleet.writable || !fleet.agents.some((a) => a.id === target.agent && a.supported))
    return "unsupported";
  if (change.wholeBot) {
    if (
      chat.scope !== "home" ||
      !chat.botRevision ||
      chat.botRevision !== before.botRevision ||
      !chat.defaults
    )
      return "stale";
    const rows = fleet.chats.filter((c) => c.bot === chat.bot);
    if (rows.some((c) => c.state !== "idle")) return "busy";
    if (
      [chat.defaults, ...rows.map((c) => c.current)].every(
        (c) =>
          c.agent === target.agent &&
          (!target.model || c.model === target.model) &&
          (!target.effort || c.effort === target.effort),
      )
    )
      return "unchanged";
    return;
  }
  if (
    chat.current.agent === target.agent &&
    (!target.model || target.model === chat.current.model) &&
    (!target.effort || target.effort === chat.current.effort)
  )
    return "unchanged";
  if (chat.current.agent === target.agent) return "unsupported";
  if (!chat.revision || chat.revision !== before.revision || !equal(chat.current, before.current))
    return "stale";
  if (chat.state !== "idle") return "busy";
}

export async function applyBatch(
  changes: Change[],
  refresh: () => Promise<Fleet>,
  commit: (change: Change) => Promise<Outcome>,
): Promise<Outcome[]> {
  const results: Outcome[] = [];
  const seen = new Set<string>();
  for (const change of changes) {
    const id = change.before.id;
    if (seen.has(id)) continue;
    seen.add(id);
    try {
      const status = validate(await refresh(), change);
      if (status) results.push({ id, status });
      else {
        const result = await commit(change);
        if (result.id !== id) throw Error("Unexpected result");
        results.push(result);
        if (result.status === "unknown") break;
      }
    } catch {
      // A transport failure may happen after the host has accepted a change.
      results.push({ id, status: "unknown" });
      break;
    }
  }
  return results;
}

export function reverse(changes: Change[], results: Outcome[]): Change[] {
  return results.flatMap(({ id, status, after }) => {
    const change = changes.find((c) => c.before.id === id);
    if (
      !change ||
      change.wholeBot ||
      status !== "applied" ||
      !after ||
      after.id !== id ||
      after.bot !== change.before.bot
    )
      return [];
    return [{ before: after, target: change.before.current }];
  });
}
