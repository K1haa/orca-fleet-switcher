export type Scope = "home" | "group" | "side";
export type Choice = { agent: string; model?: string; effort?: string };
export type Chat = {
  id: string;
  bot: string;
  name: string;
  scope: Scope;
  avatar?: string;
  defaults?: Choice;
  botRevision?: string;
  projectName?: string;
  roomName?: string;
  room?: string;
  project?: string;
  active?: string;
  current: Choice;
  state: "idle" | "busy" | "unknown";
  revision?: string;
};
export type Provider = { id: string; name: string; supported: boolean };
export type Fleet = { chats: Chat[]; agents: Provider[]; writable: boolean };
export type Change = { wholeBot?: boolean; before: Chat; target: Choice };
export type Outcome = {
  id: string;
  status: "applied" | "busy" | "stale" | "unsupported" | "unchanged" | "unknown" | "failed";
  after?: Chat;
  retainedOptions?: number;
};
export type Model = { id: string; efforts: string[] };
declare module "orca" {
  interface PluginPanelEvents {
    "fleet.refresh": null;
  }
  interface PluginRequests {
    "fleet.list": { output: Fleet };
    "fleet.models": { input: { agent: string }; output: Model[] };
    "fleet.apply": { input: { changes: Change[] }; output: Outcome[] };
  }
}
