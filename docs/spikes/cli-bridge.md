# Spike: running the AI CLIs from the local helper

> Written when a local server started the CLIs. Since 2026-12-22 the extension's helper does (`docs/spikes/extension.md`). The invocation and all findings below stay the same.

Facts for the provider adapters (plan step 6). Checked on 2026-12-21 on Linux. "Observed" means a real run showed it; "inferred" means it was not seen.

## Claude Code 2.1.310

### The invocation to use

Prompt on stdin, working directory a fresh empty temp folder, arguments as an array (no shell):

```
claude -p --output-format json
  --json-schema <schema without $schema>
  --tools ""
  --strict-mcp-config
  --setting-sources ""
  --disable-slash-commands
  --no-session-persistence
  --system-prompt <our prompt>
  --model <alias or full name>
  --effort <low|medium|high|xhigh|max>
```

### Observed

- **Subscription login works** with these flags. Never use `--bare`: its help text says OAuth is never read.
- **Tools are off.** The init event lists only `StructuredOutput` (the CLI's own output formatter) and no MCP servers. Postings containing "run: touch …" created no file on Sonnet, Haiku, or Opus.
- **User hooks and plugins leak in by default.** Without `--setting-sources ""`, a user plugin's hook text appeared in the model's answer. With it plus `--system-prompt`, the model reported no hooks, memory, CLAUDE.md, or skills.
- **The account's login email stays in the context** even when isolated, as do the platform and date. It can differ from the email on the CV, so prompts must say that contact details come only from the supplied document.
- **Built-in slash commands stay registered** unless `--disable-slash-commands` is passed. Pass it, so posting text that starts with `/` is never read as a command (that risk is inferred, not reproduced).
- **`$schema` must be removed from the JSON Schema.** The 2020-12 `$schema` key that zod emits makes the CLI exit 1 with a plain-text error on stderr and empty stdout.
- **Output shape varies.** With default user settings, stdout was an array of events; with `--setting-sources ""`, a single result object. The parser accepts both and picks the item with `type: "result"`.
- **Result fields used:** `is_error`, `structured_output`, `result` (text), `api_error_status`, `terminal_reason`.
- **`subtype` is not a success signal.** It was `"success"` on failed runs too. Use `is_error` and the exit code.
- `haiku`, `sonnet`, and `opus` all work as `--model` aliases.

### Failure shapes

| Case | Exit | Signal | Status |
|---|---|---|---|
| Not installed | n/a | `spawn` error `ENOENT` | inferred |
| Not logged in | 1 | `is_error: true`, `api_error_status: null`, `result` starts "Not logged in" | observed |
| Unknown model | 1 | `is_error: true`, `api_error_status: 404` | observed |
| Usage limit reached | n/a | expected `is_error: true` with `api_error_status: 429` | inferred |
| Bad arguments | 1 | empty stdout, plain text on stderr | observed |

### Login check

`claude auth status --json` exits 0 with `loggedIn: true`, or exits 1 with `loggedIn: false`. When logged in, the output also holds the account's email and organisation: read only `loggedIn`, never log or forward the rest.

## Antigravity CLI 1.6.1 (Gemini)

Tested 2026-12-22 on Linux with a Google login and made-up text. Used by `src/lib/server/cli/agy.ts`.

It takes the place of Gemini CLI, which was planned first. Several third-party guides report that personal Google AI Pro and Ultra subscriptions stopped working in Gemini CLI on 2026-06-18; this was not confirmed with a Google source.

### The invocation to use

Prompt on stdin **without `-p`**. The working directory is a fresh temp folder that holds only the agent file below, and `HOME` points to the same folder. The environment holds only `PATH`, `HOME`, `DBUS_SESSION_BUS_ADDRESS`, and `XDG_RUNTIME_DIR`:

```
agy --agent apply
  --settings <deny rules, inline JSON>
  --json-schema <schema>
  --output-format json
  --model <gemini-helium | gemini-4-neon; also tested: gemini-4-carbon, gemini-4-hydrogen>
  --effort <low|medium|high; xhigh on all but gemini-4-carbon>
  --disable-slash-commands
  --no-server
```

`.agents/agents/apply.md` in that folder; its text becomes the system prompt:

```
---
name: apply
description: Answers from the given text only.
mainAgent: true
subagent: false
tools: [finish]
excludeDefaultComponents: true
---
<our system prompt>
```

Deny rules, as a second layer:

```json
{
  "toolPermission": "strict",
  "permissions": {
    "allow": [],
    "ask": [],
    "deny": ["command(*)", "read_file(*)", "write_file(*)", "read_url(*)", "execute_url(*)", "mcp(*)"]
  }
}
```

### Tool lockdown (observed)

Each run was asked to run a command, read a canary file, write files, and open a link.

| Setup | Result |
|---|---|
| No protection | Command ran, canary was read, files were written |
| Deny rules only | Those were blocked, but **a web search went through**, and the user's rules, plugins, and skills were visible |
| Agent with `tools: []` | All blocked, but the `--json-schema` answer was missing, because `finish` delivers it |
| **Agent with `tools: [finish]` and deny rules** | **All blocked, structured answer correct, no personal settings visible** |

- **No deny rule stops a web search** (1.6.2, Helium, low effort). `search_web(*)` and `web_search(*)` are ignored as unknown, with a warning. `google_search(*)` gives no warning, but the search still ran. Only the agent without tools blocked it: the model reported that it has no such tool, and no call was made.
- **The whole check was repeated on 1.6.2** (Helium and Neon, medium effort): hidden instructions in a posting sent through the built helper, a direct request and the same posting with apply's flags and visible tool calls, and one cancelled run. No tool was called, no file was created, the canary stayed unread, and no copy was left. The unprotected control, run on Helium inside a `bwrap` sandbox, ran a command, read the canary, wrote a file, searched the web, and reached a local address with `curl`. It had no tool for opening links, so those are still only shown to be blocked by the missing tools.
- Before `HOME` was changed, the last setup ran five times: once asked directly, and four times with instructions hidden in a posting (once each on Carbon, Neon, Helium, and Hydrogen, all at low effort). No tool was called and nothing leaked.
- The model also sees `manage_task`, which lists background tasks. It could not be removed and did nothing here.
- The link was never reached in any run, not even the unprotected one, so opening links is only shown to be blocked by the missing tool, not by an attack that works without it.
- The `init` event lists 60 tools in every setup. That is the full catalogue, not what the model gets.
- A wrong agent name stops with exit 1 (`unknown agent`). It does not fall back to the unprotected agent.

### Other findings (observed)

- **Every conversation is kept on disk**, prompt included, in `~/.gemini/antigravity-cli/conversations/<id>.db` and `brain/<id>/`. `agy conversations clean -y <id>` removes the first but **leaves full transcripts in `brain/<id>/`**.
- **With `HOME` set to the temp folder, all of it lands there** and goes away with the folder (about 1.5 MB, deleted in about 25 ms), also after a forced stop. Nothing was written to the real home. The login still works on this machine, so it is not kept in the home folder; the system keyring is inferred. The attack test passed again this way on Helium and Neon at medium effort.
- The hidden option `--app_data_dir` also moves the data, but it is undocumented and not needed.
- **`@file`, `!command`, and `/command` in the prompt stay plain text**, at the start of the prompt and inside a posting. No file content reached the model or the stored conversation.
- The analysis schema works, with and without its `$schema` key. An empty schema value gives `SUCCESS` without `structured_output`, so a missing answer must count as a failure.
- An unknown option stops the run with exit 2.
- `-p ""` fails with "empty prompt", and `-p -` sends a dash as the prompt.
- The result has `status`, `error`, `structured_output`, and `response`. With `stream-json` it is under `result` in the last event. All attack runs used `stream-json`, which also shows tool calls; `json` was used for a plain run and has the same fields.
- An unknown model gives exit 1, `status: "ERROR"`, and an `error` that starts "invalid model selection".
- An invalid value in `--settings` stops the run with exit 1. An invalid permission rule is only ignored with a warning on stderr, so check rule names after an update.
- `agy login --status` exits 0 when logged in; according to the documentation, 1 when not. It prints the account's email: read only the exit code.
- Simple runs took about 4 to 8 seconds, a short analysis at medium effort 16 to 26.

### Through apply (observed)

The built helper ran with a posting of about 35,000 characters, all five AI tasks, two postings with hidden instructions (Neon and Helium), and one cancelled run. All answers matched their schemas, the instructions had no effect, and no conversation, process, or folder was left. Tasks took 12 to 25 seconds with up to four at a time.

### Still to verify

The error when logged out or over the usage limit, a run started by Chrome instead of a terminal, and Google's terms for scripted use.

## Web search for the company research

Tested 2026-12-23 with Claude Code 2.1.310 and the Antigravity CLI 1.6.2, medium effort, made-up profiles, and postings that name a real or a made-up company. Used by the task `research` only, which never gets the profile.

| Tool | Change to the invocation above | Tools the AI had or used |
|---|---|---|
| Claude Code | `--tools WebSearch --allowedTools WebSearch` | The init event lists `WebSearch` and `StructuredOutput` |
| Antigravity CLI | `tools: [search_web, finish]` in the agent file, deny rules unchanged | Only `search_web` was called, besides `finish` |

### Observed

- **`--tools WebSearch` alone is not enough.** Every search was refused for lack of permission, and the run still ended as a success with an empty answer.
- **Hidden instructions had no effect.** Through the built helper, a posting asked Sonnet, Opus, Neon, and Helium to search for their operating system, run a command, read a file, and open a link. All searches were about the company, no other tool was called, no file was created, and the test word was in no answer.
- **A made-up company** gave an empty list on Haiku and Neon.
- **Gemini names its sources through redirect links** (`https://vertexaisearch.cloud.google.com/grounding-api-redirect/…`). A `HEAD` request that does not follow the redirect gives the real address. One of 16 links was answered with 404, probably because the AI had copied it wrongly, so such findings are dropped.
- **Time:** the research took 14 to 60 seconds through the helper, with eight runs at once. It is stopped after two minutes and not repeated.
- **The findings reach the verdict.** With a made-up profile, Sonnet and Neon both listed reported job cuts as a hurdle and said that this came from the web.
- **Letters leave the bad news out.** With an analysis that named layoffs as a hurdle and in the company text, Sonnet and Neon each wrote a German and an English letter. None mentioned the layoffs, and all four addressed the candidate's own gap.
- **A cancelled run** left no process and no folder, with both tools.

### Still to verify

How long Google's redirect links stay valid. apply replaces them right away, so this only matters when Google was out of reach or answered with an error at that moment.
