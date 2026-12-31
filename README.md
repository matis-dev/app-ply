<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="docs/assets/header-dark.svg" />
    <source media="(prefers-color-scheme: light)" srcset="docs/assets/header-light.svg" />
    <img src="docs/assets/header-light.svg" alt="app-ply — A personal, local-first assistant for job applications" width="880" />
  </picture>
</p>

<p align="center">
  <strong>Local-first Chrome extension for finding jobs, analysing postings, and drafting tailored cover letters and CVs.</strong>
</p>

<p align="center">
  <a href="#getting-started">Getting started</a> ·
  <a href="#first-visit">First visit</a> ·
  <a href="#how-it-works">How it works</a> ·
  <a href="#maintenance">Maintenance</a> ·
  <a href="#development">Development</a> ·
  <a href="#project-docs">Project docs</a>
</p>

---

**app-ply** is built for one person running it on their own machine. It is not a hosted service: there are no accounts, no server listening on a port, and your profile, postings, analyses, and documents stay in Chrome inside the extension (IndexedDB).

It uses your existing [Claude Code](https://code.claude.com/docs) or [Antigravity CLI](https://antigravity.google/docs/cli/reference/) (Gemini) login instead of a pay-per-use API key.

## What it does

| Area | Capabilities |
|---|---|
| **Find jobs** | Searches Germany's public job board (Bundesagentur für Arbeit), [Himalayas](https://himalayas.app) and [Jobicy](https://jobicy.com) for remote roles, and up to 20 followed companies on Ashby, Personio, Greenhouse, or Recruitee. Includes AI startup suggestions and profile-fit sorting. |
| **Analyse postings** | Fetches a posting from a link (including script-rendered pages) or pasted text, looks up the company on the web, and evaluates role and fit against your profile. Extracts salary, closing date, contact, reference number, and requested extras. |
| **Draft letters & CVs** | Writes cover letters and one-page or multi-page CVs in German or English across five templates (*My design*, *Editorial*, *Swiss*, *Brief*, *Plain, one column*). Checks for unknown numbers and exports PDF, PNG, JPEG, or one combined PDF with certificates. |
| **Answer form questions** | Reads the open questions of an application form, says which one your experience supports best, asks for the details your profile leaves out, and writes an answer you can edit, revise, and copy. |
| **Track & follow up** | Saves every posting with dates, keeps PDF copies of what you sent, raises a 14-day follow-up reminder, tracks outcomes (interview, offer, rejection, withdrawal), and stores private notes that are never sent to the AI. |
| **Back up & move** | Exports and restores your full data, certificates, and kept sent PDFs as a local backup file, with a reminder when changes have not been backed up. |

> **Status:** Pre-release. Setup, profile, job search, analysis, applications, cover letters, CVs, and backup work with Claude or Gemini. Form filling is not implemented yet.

## Getting started

### Prerequisites

- **OS & browser:** Linux with Google Chrome 145 or later
- **Runtime & package manager:** [Node.js](https://nodejs.org) 24 and [pnpm](https://pnpm.io)
- **AI CLI (at least one, installed and logged in):**
  - [Claude Code](https://code.claude.com/docs) — log in with `claude auth login`
  - [Antigravity CLI](https://antigravity.google/docs/cli/reference/) (Gemini) — log in with `agy login`

### Install and load the extension

1. Clone the repository, build app-ply, and register the local helper with Chrome:

   ```sh
   git clone https://github.com/matis-dev/app-ply.git
   cd app-ply
   pnpm install
   pnpm build
   pnpm helper:install
   ```

   `pnpm helper:install` writes one file, `~/.config/google-chrome/NativeMessagingHosts/app.app_ply.helper.json`. It lets this extension, and no other, start the helper. If you use Chrome from Flatpak, also follow [Chrome from Flatpak](#chrome-from-flatpak).

2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked**, and select `dist/extension`. Keep the folder where it is: Chrome loads the extension from there.

3. Click the app-ply icon in the Chrome toolbar. Chrome may hide it behind the puzzle-piece button, where you can pin it.

## First visit

1. **Set up** — Choose the AI provider, check the connection, and pick a model and effort level. You can switch later in **Settings**.
2. **Build your profile** — Upload your CV as a PDF, let the AI turn it into a profile text, and correct anything that is wrong. It is all that an analysis knows about you.
3. **Check your CV details** — Open **Profile and CV**, then choose **Fill in from my profile**. The AI copies your jobs, dates, skills, and contact details from the text. Your CV appears in the middle: click any part of it to edit it. Check every field, because your documents use them exactly as written. Add a photo under **Photo and name** if you want one, and add references and degrees as PDF files under **Certificates** in the order an employer should see them.
4. **Find jobs** — Enter up to three job titles and choose where to look: around a place in Germany, remote in Germany, or remote in Europe.
   - **Companies you follow:** add up to 20 companies by the link to their job page on Ashby (`https://jobs.ashbyhq.com/...`), Personio (`https://....jobs.personio.de`), Greenhouse (`https://job-boards.greenhouse.io/...`), or Recruitee (`https://....recruitee.com`). app-ply shows how many jobs are open and a few titles before you confirm, and lets you correct the company name.
   - **Suggest startups:** enter an optional field or region. One AI run searches current startup rankings without your profile, leaving out companies you already follow, and app-ply looks up each startup's public job list on the four hiring systems. The middle pane lists up to 10 startups with a sentence, source link, and either their open job count, up to five titles, and job page link, or their website when no list is found. Nothing is ticked beforehand; check the titles before following because a guessed name can match another company, and rankings mostly reflect funding and growth. Suggestions are not stored and stay until you close them, run again, or leave **Find jobs**.
   - **Search & status:** open jobs from followed companies that match a wanted title, are open in Germany, Europe, or without a stated country, and fit your working hours join the list with no 28-day age limit, marked with the company's own job page. The link of an opened job names the site it leads to, because some companies on Greenhouse and Recruitee link to their own site. Beside **Search**, the form names the job boards and number of companies that the search asks, and which boards it leaves out and why. During the search, the middle pane shows what each source returns; afterwards, one line above the jobs says how many answered in full and names the others (open it to see counts per source and where app-ply stopped at its limit).
   - **Duplicates & profile fit:** jobs you already have an application for are marked **Analysed** (or **Applied** with the day) and are not compared again. A job under another link whose title and company match an application says **You may know this job**, links to that application when opened, and is still compared. With **Compare with my profile** turned on, one AI run sorts up to 25 unanalysed jobs—followed companies first, then the newest from the job boards—into good, possible, and poor fit with a reason for each, and more when you ask for them. Without a profile or with comparison off, jobs are sorted by date. **Analyse this job** fills in **New posting**, and **Dismiss** keeps a job out of later searches.
   - *Recruitee notice:* Recruitee has announced that it will stop answering without a key from 10 February 2027. From then on, a search will name companies followed there as not answering, and you can stop following them.
5. **Analyse a posting** — Open **New posting** and fetch it from a link or paste its text (links also work for many pages that build their text with scripts). app-ply looks up the company first; to save tokens, turn off **Look up the company on the web** (your choice is remembered). The analysis opens under **Applications** with a saved copy of the posting and links to what was found on the web.
   - If another application has the same job title and company, the application notes that it may be for the same job and links to it.
   - **At a glance** shows salary, closing date, contact, and reference number when stated; **The posting asks for** lists extras such as a salary expectation, start date, or certificates; the list shows the closing date until you apply.
   - If the web search fails, you still get the analysis and it says so. **Analyse again** re-analyses the saved posting with your current profile while leaving your letter and CV untouched; **Bring back the analysis from …** undoes it once. The application tells you when your profile has changed since its analysis.
6. **Write the letter and the CV** — Every application names its next step. Write the cover letter, then adapt your CV, in German or English, choosing between five templates: *My design*, *Editorial*, *Swiss*, *Brief*, or *Plain, one column*.
   - **The posting asks for** stands beside the cover letter so you can add those points by hand; the AI is told to leave out facts that are not in your profile and not to invent figures or use placeholders. Read the letter before you send it, because that is a rule rather than a guarantee.
   - For a CV, choose **One page** or **More pages**. On one page, app-ply makes the type slightly smaller and has the AI shorten the text until it fits. Edit the text directly, or tell it what to change.
   - **Numbers to check** lists digits in a letter, or in *About me* and CV tasks, that do not appear in your profile or CV details. It compares digits only, and a number counts as known wherever it appears in your profile (`8 months` also covers `8 years`).
   - Your default template and CV length under **Profile and CV → Template and length** apply to new applications. Download as PDF, PNG, or JPEG, or use **Download letter and CV as one PDF** to combine both with the certificates you tick. Check every page before sending.
7. **Answer the questions of the form** — Some forms ask open questions, such as "Describe a time you changed a product request". Open **Questions** in the application, paste the whole part of the form with its rules, and choose **Read the questions**.
   - app-ply lists each question with its rules, what fits in your profile, and what is missing. When the form asks for only some of the answers, the best supported ones are marked **Recommended**.
   - Add rough notes under **Your notes for this answer**, then choose **Write answer**. When nothing in your profile fits, you need notes first. Edit the answer, tell the AI what to change, undo one step, and copy it.
   - Salary, start date, and similar facts are **Yours to answer**: app-ply writes no text for them.
   - The AI is told to use only your profile and these notes. That is a rule rather than a guarantee, so check every claim. **Numbers to check** lists digits that are in neither. Leaving the page stops a run, and your texts are kept.
8. **Mark as applied** — Once sent, enter the date on the application. app-ply saves a copy of your cover letter and CV as PDF files under **What you sent**, so you can open or download what you sent even after editing your texts, template, or photo.
9. **Follow up** — While waiting for a reply, app-ply sets a follow-up day 14 days after you applied. When that day arrives, the application moves to the top of **Applications** and shows **Time to follow up**. Press **I followed up** to move the reminder 14 days forward, or change or clear the date under **Follow up** (leaving it empty stops reminders). Nothing outside app-ply reminds you.
10. **Record the outcome** — Once applied, an application shows **Waiting for a reply** until you record an interview, offer, rejection, or withdrawal with its date under **Outcome**. You can remove a wrong entry so the previous one counts again. The list shows the latest outcome alongside the applied date. An interview date can be in the future, and app-ply does not remind you of it.
11. **Keep notes** — Every application has a **Notes** field for names, calls, and interview details. It saves as you type, keeps line breaks, is included in backups, and is never sent to the AI.

> [!IMPORTANT]
> **Your data lives inside the extension. Removing the extension from Chrome deletes it.** Download a backup regularly (**Settings → Your data**). A **Not backed up** button appears at the top of every page when you have unbacked changes and have never made a backup, or when the last backup is more than a week old. The same file moves your data to another computer; it is not encrypted.
>
> Backups hold your certificates and kept copies of **What you sent**. Other PDFs are not stored—app-ply keeps the text and renders them again on download.

## How it works

- **Extension:** a Chrome extension built with SvelteKit. Its pages hold everything you see, and your profile, postings, analyses, and documents live in IndexedDB.
- **Helper:** extensions cannot spawn programs, so Chrome starts a small local helper per task via native messaging and ends it afterwards. The helper runs your chosen AI CLI, queries job boards, fetches job links, and prints PDFs with Chrome. Nothing listens on a port.

### Data boundaries

| Target | What is sent |
|---|---|
| **AI provider** (Anthropic via Claude Code, or Google via Antigravity CLI) | An analysis is normally two runs: the first searches the web for the company **without your profile** (can be turned off); the second gets your profile **without web search**. Startup suggestions in **Find jobs** also run with web search and **without your profile** (only the optional field/region and followed company names). For form questions, the text you paste and your notes for that answer are sent with your profile, **without web search**. The private **Notes** of an application are never sent. See [docs/security.md](docs/security.md). |
| **Job boards** (Bundesagentur für Arbeit; plus Himalayas and Jobicy for remote jobs) | Only the job titles, place with radius, and hours/agency filters from the form. Never your profile, excluded words, or followed companies. For your first search, app-ply pre-fills title and city from your CV details so you can edit them before searching. |
| **Hiring systems** (Ashby, Personio, Greenhouse, Recruitee) | Only the company name/slug from the link (or candidate names derived from suggested startups' names and websites, without sending the field, your profile, or that they were suggested). Never your job titles, place, filters, profile, or other followed companies. |

### Extension permissions

| Permission | Why |
|---|---|
| Communicate with a program on your computer (`nativeMessaging`) | Starts the local helper |
| Unlimited storage (`unlimitedStorage`) | Prevents Chrome from clearing your data when the disk is full |

app-ply has no access to the websites you visit.

## Maintenance

### Update

```sh
pnpm build
pnpm helper:install
```

Then click the reload button for app-ply on `chrome://extensions` and reopen any app-ply tab right after building so open tabs do not miss replaced files. Your data stays.

Run `pnpm helper:install` again after updating Node.js or moving the repository folder; it stores where Node.js and the AI tools are.

### Chrome from Flatpak

Flatpak isolates Chrome from the host, so it cannot start the helper on its own. `pnpm helper:install` detects Flatpak Chrome and writes two additional files into `~/.var/app/com.google.Chrome/config/google-chrome/NativeMessagingHosts`: `app.app_ply.helper.json` and `app-ply-helper` (which starts the helper outside the sandbox).

Chrome also needs one-time permission to start programs outside its sandbox (`--talk-name`) and read the extension folder (`--filesystem`). Run this inside the `app-ply` folder, then quit Chrome completely and reopen it:

```sh
flatpak override --user --talk-name=org.freedesktop.Flatpak --filesystem="$PWD/dist/extension:ro" com.google.Chrome
```

> [!WARNING]
> **This weakens the Flatpak sandbox:** with `--talk-name=org.freedesktop.Flatpak`, Chrome can start any program on your computer, not only the helper. To keep the sandbox closed, use Chrome from Google's own package instead. To revoke the permissions later, see [Remove](#remove).
>
> Printing PDFs also requires Google Chrome or Chromium installed outside Flatpak (such as Google's own package); the helper cannot print with the Flatpak build.

### Move from the version before the extension

Download a backup in the old app (**Settings → Backup**), then restore it in the extension's **Settings**.

### Remove

Download a backup first if you want to keep your data. Run `pnpm helper:remove`, then remove app-ply on `chrome://extensions`. With Chrome from Flatpak, also revoke both permissions from the `app-ply` folder:

```sh
flatpak override --user --no-talk-name=org.freedesktop.Flatpak --nofilesystem="$PWD/dist/extension" com.google.Chrome
```

## Development

| Command | What it does |
|---|---|
| `pnpm build` | Build the extension and helper into `dist/` |
| `pnpm helper:install`, `pnpm helper:remove` | Register or unregister the helper with Chrome |
| `pnpm lint` | Check formatting and lint rules |
| `pnpm check` | Compile translations and run type checks |
| `pnpm test:coverage` | Run unit and security tests |
| `pnpm test:e2e` | Run browser, screenshot, and accessibility tests |

Before the first browser test, run `pnpm exec playwright install chromium`. Tests build into `e2e/.dist` so they do not touch the extension you use, and use stand-in CLIs in `e2e/bin` rather than a real AI. Interface texts live in `messages/en.json`.

## Project docs

| Document | Contents |
|---|---|
| [CHANGELOG.md](CHANGELOG.md) | What changed, and when |
| [DECISIONS.md](DECISIONS.md) | Why the project is built this way, including rejected alternatives |
| [docs/security.md](docs/security.md) | How app-ply defends against postings with hidden instructions, and how that is verified |
| [docs/spikes/cli-bridge.md](docs/spikes/cli-bridge.md) | How the helper runs Claude Code and the Antigravity CLI safely |
| [docs/spikes/pdf.md](docs/spikes/pdf.md) | How the helper prints PDFs safely |
| [docs/spikes/extension.md](docs/spikes/extension.md) | How the extension and helper communicate |
