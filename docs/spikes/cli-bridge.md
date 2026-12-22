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

## Gemini CLI

**Blocked: not installed on this machine.** From its documentation only: `-p` for non-interactive runs, `-o json` (fields `response`, `stats`, `error`), `-m` (`auto`, `pro`, `flash`, `flash-lite`). No "all tools off" flag and no effort setting were found there.

Still to verify once it is installed and logged in: subscription login in non-interactive mode, a way to disable every tool, isolation from user settings, a login check, and failure shapes. If tools cannot be disabled, the adapter is not shipped without the owner's decision (plan, Ask Before).
