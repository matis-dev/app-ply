# apply

A personal, local-first assistant for job applications. Give it a job posting (a link or pasted text) and it analyses the company, the role, and how well you fit, using a profile built from your CV. It saves every posting you consider, with the date, so you always know where you applied. Later slices draft cover letters and CVs in your own template and help fill in application forms.

## Who it is for

One person running it on their own machine. It is not a hosted service: there are no accounts, and your data stays in your browser.

## How it works

- **Interface and data:** a SvelteKit app in your browser. Your profile, postings, and analyses are stored in the browser's IndexedDB.
- **AI:** the app's local server runs Claude Code, which you are already logged into, so calls use your existing subscription instead of a pay-per-use API key. The same server fetches job links. Gemini CLI support is planned.

## Getting started

You need [Node.js](https://nodejs.org) 24, [pnpm](https://pnpm.io), and [Claude Code](https://code.claude.com/docs) installed and logged in (`claude auth login`).

```sh
pnpm install
pnpm start
```

Open the address it prints (`http://localhost:4173`). On the first visit:

1. **Set up:** check the connection to Claude Code, then choose a model and effort level.
2. **Build your profile:** upload your CV as a PDF, let the AI turn it into a profile, and correct anything that is wrong. Every analysis uses only what the profile says.
3. **Analyse a posting:** fetch it from a link or paste its text. The analysis is saved to Records with the date and a copy of the posting.

Always use the same address: the browser keeps separate data for `localhost` and `127.0.0.1`. There is no backup function yet, so clearing your browser's site data deletes your records.

## Development

| Command | What it does |
|---|---|
| `pnpm dev` | Start the development server |
| `pnpm lint` | Check formatting and lint rules |
| `pnpm check` | Generate the translations and check types |
| `pnpm test:coverage` | Run the unit and security tests |
| `pnpm test:e2e` | Run the browser, screenshot, and accessibility tests |

Before the first browser test, run `pnpm exec playwright install --only-shell chromium`. No test calls a real AI: they use the stand-in tool in `e2e/bin`. Interface texts are in `messages/en.json`.

## Status

Pre-release. The first slice works: setup, profile, analysis, and records. Next come cover letters and CVs in your own template. There is no Gemini CLI support yet.

## Project docs

- [CHANGELOG.md](CHANGELOG.md): what changed, and when.
- [DECISIONS.md](DECISIONS.md): why the project is built this way, including what was rejected.
- [docs/spikes/cli-bridge.md](docs/spikes/cli-bridge.md): how the app runs Claude Code safely, and what was tested.
