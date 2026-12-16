# Fleet Switcher for Orca

Choose the provider for the next ordinary message in selected local bot chats. Filter by bound project, Home, side chat or group room. Select one participant, several, or all visible rows. Review the provider, model and effort before confirming.

**Requires both the Orca runtime and CLI with `orca bot chats targets` and `orca bot chats stage`.** Check both commands with `--help`. The [Orca development branch](https://github.com/K1haa/orca/tree/feat/bot-chat-provider-switch) includes them. A stock build without these commands cannot switch chats through this panel.

## Try it

1. Use an isolated development profile and its matching Orca CLI. Run `orca bot chats targets --json` to check local support.
2. Run `orca plugin install K1haa/orca-fleet-switcher`. Review the source and requested access before approving the exact fingerprint shown by Orca. For development, use `orca plugin dev load .` in this repository.
3. Open **Fleet Switcher** and press **Refresh fleet**. The shortcut Cmd+Option+Shift+F on macOS or Ctrl+Alt+Shift+F on other platforms refreshes open panels. It never applies changes.
4. Select a room or project and the chats to change. Pick a provider. Model and effort are optional when the host supports discovery. Save frequently used choices as presets. **Preview** shows the affected sessions. **Confirm** stages the selection. The RU/EN control switches the panel language.
5. Send a new message in the original chat when ready. After a usage limit, check what was already done before asking the bot to continue. Provider-specific retry, auto-continue and internal continuation can stay with the old provider.

## Scope and privacy

- The plugin is a trusted worker running with your OS account privileges. It invokes the local Orca CLI with argument arrays, reads chat metadata and queries model catalogs on demand. A provider may contact its service for discovery. No transcript, credentials or project files are stored by this plugin. Only language and presets persist.
- Switching can share conversation context with another provider on the next send. Select providers authorized for that project. Orca handles the handoff inside the same session. Private provider state, complete transcript transfer and automatic resumption are not guaranteed.
- Home changes can affect later chats and automations. A room selection applies to that local member session only. Remote members, closed chats, other users' Homes and terminal-only agents are outside scope. Project filters use bound project IDs. A side chat is distinguished by its session suffix.
- This is a cross-provider tool. Use the native picker for same-provider model changes. A staged choice is not a successful model invocation. The host can still refuse the switch at send time.
- Changes run sequentially. Busy, stale or unavailable rows are skipped. An unknown outcome stops the batch. Refresh and review before retrying. **Preview reversal** applies only to confirmed changes in the last batch with unchanged revisions. It cannot undo a message or restore a previous provider's private state.

## Development

Use Node 24 and a matching Orca CLI. Run `npm ci`, `orca plugin types .`, `npm test`, `npm run check` and `orca plugin validate .`. No build step is required. Tests use synthetic data. Tested on Apple Silicon macOS. Windows and Linux remain unverified.
