import type { OrcaWorkerApi } from "orca/worker";
import { execFile } from "node:child_process";
import { existsSync } from "node:fs";
import { join } from "node:path";
import { homedir } from "node:os";
import { applyBatch } from "./plan";
import type { Fleet, Model, Outcome, Chat, Change } from "./protocol";

function cli<T>(args: string[]): Promise<T> {
  return new Promise((resolve, reject) => {
    const root = process.env.ORCA_USER_DATA_PATH;
    if (!root) return reject(Error("Missing Orca profile"));
    const launcher = join(root, "cli", "bin", process.platform === "win32" ? "orca.exe" : "orca");
    execFile(
      existsSync(launcher) ? launcher : "orca",
      [...args, "--environment", "local", "--json"],
      { cwd: homedir(), timeout: 30000, maxBuffer: 4 * 1024 * 1024, windowsHide: true },
      (error, stdout) => {
        try {
          const data = JSON.parse(stdout);
          if (error || !data.result) throw Error();
          resolve(data.result);
        } catch {
          reject(Error("Orca CLI unavailable or incompatible"));
        }
      },
    );
  });
}
async function list(): Promise<Fleet> {
  const { chats, agents } = await cli<{ chats: Chat[]; agents: string[] }>([
    "bot",
    "chats",
    "targets",
  ]);
  return { chats, agents: agents.map((id) => ({ id, name: id, supported: true })), writable: true };
}
async function models(agent: string): Promise<Model[]> {
  // Kimi supports chat handoff but exposes no launch-time model catalog.
  if (agent === "kimi") return [];
  const data = await cli<{ models: { id: string; efforts?: { value: string }[] }[] }>([
    "agent",
    "models",
    "--agent",
    agent,
  ]);
  return data.models.map((m) => ({ id: m.id, efforts: m.efforts?.map((e) => e.value) ?? [] }));
}
async function stage({ before, target, wholeBot }: Change) {
  const args = [
    "bot",
    "chats",
    "stage",
    "--chat",
    before.id,
    "--revision",
    wholeBot ? before.botRevision! : before.revision!,
    "--scope",
    wholeBot ? "bot" : "chat",
    "--agent",
    target.agent,
  ];
  if (target.model) args.push("--model", target.model);
  if (target.effort) args.push("--effort", target.effort);
  return cli<Outcome>(args);
}
export default function activate(orca: OrcaWorkerApi) {
  orca.commands.register("fleet.refresh", () => {
    orca.panels.post("fleet.refresh", null);
    return "Refresh requested for open Fleet Switcher panels.";
  });
  let running = false;
  orca.panels.handle("fleet.list", list);
  orca.panels.handle("fleet.models", async ({ agent }) => models(agent));
  orca.panels.handle("fleet.apply", async ({ changes }) => {
    if (running) throw Error("Already switching");
    running = true;
    try {
      const deadline = Date.now() + 80000;
      const snapshot = await list();
      const catalog = new Map<string, Model[]>();
      return await applyBatch(
        changes,
        async () => snapshot,
        async (change) => {
          if (Date.now() > deadline) return { id: change.before.id, status: "failed" };
          const { agent, model, effort } = change.target;
          const existing = snapshot.chats.find((c) => c.id === change.before.id)?.current;
          const retained =
            change.wholeBot &&
            existing?.agent === agent &&
            existing.model === model &&
            existing.effort === effort;
          if ((model || effort) && !retained) {
            if (!catalog.has(agent)) catalog.set(agent, await models(agent));
            const item = catalog.get(agent)?.find((m) => m.id === model);
            if (!item || (effort && !item.efforts.includes(effort)))
              return { id: change.before.id, status: "unsupported" };
          }
          if (Date.now() > deadline) return { id: change.before.id, status: "failed" };
          return stage(change);
        },
      );
    } finally {
      running = false;
    }
  });
}
