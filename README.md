<h1 align="center">Fleet Switcher for Orca</h1>
<p align="center">Change providers for your whole team or just one bot in a group chat.</p>
<p align="center">
  <a href="https://github.com/K1haa/orca-fleet-switcher/releases/tag/v0.2.1">v0.2.1</a> ·
  <a href="#installation">Installation</a> ·
  <a href="https://github.com/stablyai/orca/pull/71503">Orca integration</a> ·
  <a href="LICENSE">MIT</a>
</p>

<p align="center"><img src="docs/images/bots.png" width="562" alt="Fleet Switcher shows Researcher on Kimi and Reviewer on OpenCode"></p>

> [!IMPORTANT]
> Both the Orca app and its CLI need the changes in [Orca PR #71503](https://github.com/stablyai/orca/pull/71503). The [development branch](https://github.com/K1haa/orca/tree/feat/bot-chat-provider-switch) includes them. The version number alone cannot confirm compatibility.

## Choose the scope

| Move the team to Codex | Switch only Reviewer to Cursor |
| --- | --- |
| <img src="docs/images/team.png" alt="Both idle bots selected for Codex with medium effort" width="420"> | <img src="docs/images/room.png" alt="Only Reviewer selected in the Obsidian QA group" width="420"> |
| **Bots** updates each selected bot’s default and stages the change across its open local chats. A busy chat blocks that bot. | **Chats** lets you pick individual conversations. Selecting Reviewer in this group leaves its Home and Researcher unchanged. |

**Mixed teams.** If Researcher already runs Codex at low effort and Reviewer runs Kimi, switching both to Codex at high effort keeps Researcher’s existing chat at low effort. Reviewer gets the new setting. The bot defaults reflect your selection. The result shows how many chats kept different settings on a compatible Orca build. Use the native chat picker to adjust those chats.

Switching sends no message. **Send a new message in the same conversation** to use the new provider. If a quota interrupted work, ask the bot to check the last completed step before continuing. Retry and automatic continuation may still use the original provider.

## Installation

Check the CLI paired with your running Orca app. The stage command must support `--scope bot`.

```sh
orca bot chats targets --json
orca bot chats stage --help
```

Install the tagged version from GitHub.

```sh
orca plugin install K1haa/orca-fleet-switcher@v0.2.1
```

Orca asks you to approve a **trusted worker**. Review the source and permissions, then rerun the command with the exact `--approve <fingerprint>` shown by your CLI. The worker runs with your operating system account’s privileges.

## First switch

1. Open **Fleet Switcher**. Choose **Bots** for defaults or **Chats** for individual sessions.
2. Click **Change** on one row or select several checkboxes. Check the names and count.
3. Choose a different provider. Set a model and effort when available. **Save preset** keeps a combination for later.
4. Click **Switch bots** or **Switch chats**. Check the results, then return to the original chat to continue.

<details>
<summary>How to tell Home and group sessions apart</summary>

<img src="docs/images/chats.png" width="562" alt="Two Home sessions and two participants in Fleet · Obsidian QA">

Each row pairs a bot with a conversation. Filter by chat type to narrow the list. Changing Home can affect future chats and automations. Group changes apply only to the selected local member. Remote members, closed chats, other owners’ Homes and terminal-only agents are outside this panel’s scope.

</details>

Use **Refresh** after changes in another window. On macOS, **⌘ ⇧ ⌥ F** refreshes open panels. The panel supports English and Russian.

For a single bot, the companion Orca change also adds **Switch provider…** to the sidebar context menu. That shortcut works independently of the plugin. Use Orca’s model picker for changes within one provider.

## Privacy and recovery

- **History.** Orca may share prior conversation context with the next provider. Choose a provider authorized for the project. Complete transcripts, private provider state and automatic resumption are not guaranteed.
- **Storage.** The worker calls the local Orca CLI, reads chat metadata and requests model lists on demand. Discovery may contact the provider. The plugin saves only language and presets.
- **Partial changes.** Changes run sequentially. Busy, stale or unavailable targets can be skipped. An uncertain result stops the batch. Refresh before retrying. Earlier successful changes can remain in effect.
- **Reversal.** In Chats, **Review reversal** covers confirmed changes from the latest batch whose revisions still match. It cannot recall messages. A staged choice can still fail on the next send.

## Development

Use Node.js 24 and a matching Orca CLI with an isolated development profile.

```sh
npm ci
orca plugin types .
npm test
npm run check
orca plugin validate .
orca plugin dev load .
```

Tests use synthetic data. Verified on macOS with Apple Silicon. Windows and Linux remain unverified.
