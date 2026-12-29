# app-ply

A personal, local-first assistant for job applications. It finds jobs on open job boards and sorts them by how well they fit you. Give it a job posting (a link or pasted text) and it looks up the company on the web, then analyses the company, the role, and how well you fit, using a profile built from your CV. It saves every posting you consider, with the date, so you always know where you applied. It drafts cover letters and CVs in your own template and turns them into PDFs. Help with filling in application forms is planned.

## Who it is for

One person running it on their own machine. It is not a hosted service: there are no accounts, and your data stays in your browser, inside the extension.

## How it works

- **Extension:** app-ply is a Chrome extension, built with SvelteKit. Its pages hold everything you see, and your profile, postings, analyses, and documents are stored inside it (IndexedDB).
- **Helper:** an extension cannot start programs, so a small helper on your computer does that. Chrome starts it for each task and ends it afterwards. It runs the AI tool you choose, Claude Code or the Antigravity CLI (Gemini). You are already logged into it, so AI calls use your existing subscription instead of a pay-per-use API key. It also asks the job boards, fetches job links, and prints PDFs with your Chrome. There is no server, and nothing listens on a port.

Your profile and the postings are sent to the AI provider you choose: Anthropic for Claude Code, Google for Gemini. An analysis is normally two runs: the first searches the web for the company and does not get your profile, the second gets your profile and cannot search. You can turn the first one off. Asking for startup suggestions in **Find jobs** is also a web-search run without your profile: your AI provider gets only the optional field or region you enter and the names of companies you follow. [docs/security.md](docs/security.md) explains why. Your notes on an application are never sent to the AI.

A job search goes to Germany's public job board (Bundesagentur für Arbeit), and for remote jobs also to [Himalayas](https://himalayas.app) and [Jobicy](https://jobicy.com). They get the job titles, the place with its radius, and the filters for hours and agencies that are in the form, and nothing else about you. If you follow companies under **Companies you follow**, the helper also reads each company's public job list from the hiring system it uses: Ashby, Personio, Greenhouse, or Recruitee. It sends only the company name from the link. When you ask for startup suggestions, the helper tries candidate names derived from each suggested startup's name and website on those four systems without sending the field, your profile, or that the names were suggested. The hiring systems never receive your job titles, place, filters, or profile, none of them learns which companies you follow on another one, and the job boards never learn which companies you follow. For your first search, app-ply fills in the title and the city from your CV details, and you can change them before you press Search. The words you leave out stay on your computer.

## Getting started

app-ply runs on Linux with Google Chrome 145 or later. You need [Node.js](https://nodejs.org) 24, [pnpm](https://pnpm.io), and at least one of these AI tools, installed and logged in:

- [Claude Code](https://code.claude.com/docs): log in with `claude auth login`
- [Antigravity CLI](https://antigravity.google/docs/cli/reference/) for Gemini: log in with `agy login`

1. Build app-ply and tell Chrome where its helper is:

   ```sh
   pnpm install
   pnpm build
   pnpm helper:install
   ```

   The last command writes one file, `~/.config/google-chrome/NativeMessagingHosts/app.app_ply.helper.json`. It lets this extension, and no other, start the helper. If you use Chrome from Flatpak, also follow [Chrome from Flatpak](#chrome-from-flatpak).
2. Open `chrome://extensions`, turn on Developer mode, choose "Load unpacked", and select the folder `dist/extension`. Keep the folder where it is: Chrome loads the extension from there.
3. Click the app-ply icon. Chrome may hide it behind the puzzle-piece button, where you can pin it.

On the first visit:

1. **Set up:** choose the AI provider, check the connection, then choose a model and effort level. You can switch later in Settings.
2. **Build your profile:** upload your CV as a PDF, let the AI turn it into a profile text, and correct anything that is wrong. It is all that an analysis knows about you.
3. **Check your CV details:** open Profile and CV, then choose Fill in from my profile. The AI copies your jobs, dates, skills, and contact details from the text. Your CV appears in the middle: click a part of it to change it. Check every field, because your documents use them exactly as written. Add a photo under Photo and name if you want one. Under Certificates, add references and degrees as PDF files, in the order an employer should see them.
4. **Find jobs:** enter up to three job titles and choose where to look: around a place in Germany, remote in Germany, or remote in Europe. Under **Companies you follow**, you can add up to 20 companies by the link to their job page on Ashby (`https://jobs.ashbyhq.com/...`), Personio (`https://....jobs.personio.de`), Greenhouse (`https://job-boards.greenhouse.io/...`), or Recruitee (`https://....recruitee.com`): app-ply shows how many jobs are open and a few titles before you confirm and lets you correct the company name. You can also use **Suggest startups** there (with an optional field or region): one AI run searches current startup rankings without your profile, leaving out companies you already follow, and app-ply looks up each startup's public job list on the four hiring systems. The middle pane lists up to 10 startups with a sentence, source link, and either their open job count, up to five titles, and job page link, or their website when no list is found. Nothing is ticked beforehand; check the titles before following because a guessed name can match another company, and rankings mostly reflect funding and growth. Suggestions are not stored and stay until you close them, run again, or leave Find jobs. Then press Search. Open jobs from followed companies that match a wanted title, are open in Germany, Europe, or without a stated country, and fit your working hours join the list with no 28-day age limit, marked with the company's own job page. The link of an opened job names the site it leads to, because some companies on Greenhouse and Recruitee link to their own site. Beside the Search button, the form names the job boards and the number of companies that the search asks, and which boards it leaves out and why. During the search, the middle pane shows what each of them gets. Afterwards, one line above the jobs says how many of them answered in full and names the others. Open it to see how many jobs each one sent, how many are in your list, and where app-ply stopped at its limit, so that there may be more. Jobs you already have an application for are marked **Analysed** (or **Applied** with the day) in the list and are not compared again. A job under another link whose title and company match an application says **You may know this job** in the list, links to that application when opened, and is still compared. With **Compare with my profile** turned on, the AI sorts up to 25 jobs that you have not analysed yet—followed companies first, then the newest from the job boards—into good, possible, and poor fit, with a reason for each, and more when you ask for them. Each comparison is one AI run. Without a profile, or with the comparison turned off, jobs are sorted by date. **Analyse this job** fills in New posting for you, and **Dismiss** keeps a job out of later searches. Recruitee has announced that it will stop answering without a key from 10 February 2027. From then on, a search will name companies followed there as not answering, and you can stop following them.
5. **Analyse a posting:** open New posting and fetch it from a link or paste its text. A link also works for many pages that build their text with scripts. app-ply looks up the company first, which can take a minute. This is a second AI run; to save tokens, turn off **Look up the company on the web**, and app-ply remembers that. The analysis opens under Applications and stays there with a copy of the posting and links to what was found on the web. When another application has the same job title and company, the application says that it may be for the same job and links to it. **At a glance** also shows the salary, closing date, contact, and reference number if the posting states them, **The posting asks for** lists extras such as a salary expectation, start date, or certificates when the posting asks for them, and the list shows the closing date until you have applied. If the search fails, you still get the analysis, and it says so. **Analyse again** on an application analyses the saved posting with your current profile and leaves your letter and CV as they are; **Bring back the analysis from …** undoes it once. The application tells you when your profile has changed since its analysis.
6. **Write the letter and the CV:** every application names its next step. Write the cover letter, then adapt your CV, in German or English, choosing between five templates: My design, Editorial, Swiss, Brief, or Plain, one column. What the posting asks for stands beside the cover letter so you can add those points by hand; the AI is told to leave out facts that are not in your profile and not to invent figures or use placeholders. That is a rule, not a guarantee, so read the letter before you send it. For a CV, first choose one page or more pages. On one page, app-ply makes the type slightly smaller and has the AI shorten the text until it fits. Edit the text, or say what should change. **Numbers to check** lists the numbers in a letter, or in About me and the tasks of a CV, that your profile and CV details do not contain. It compares digits only, and a number counts as known wherever it appears in your profile: "8 months" there also covers "8 years" in a letter. The template and CV length you pick under **Profile and CV → Template and length** are what new applications start with. Then download the page as PDF, PNG, or JPEG. **Download letter and CV as one PDF** puts both into one file, followed by the certificates you tick. Look at every page before you send it.
7. **Mark as applied:** once it is sent, enter the day in the application. app-ply then keeps a copy of your cover letter and CV as PDF files under **What you sent**, so you can still open or download what you sent after changing your texts, template, or photo.
8. **Follow up:** while an application is waiting for a reply, app-ply sets a follow-up day 14 days after the day you applied. Once that day arrives, the application moves to the top of Applications and says **Time to follow up**. Press **I followed up** to set the next day 14 days from today, or change or clear the day under **Follow up** (leaving it empty stops app-ply from asking). Nothing outside app-ply reminds you.
9. **Record the outcome:** once an application is marked as applied, it says **Waiting for a reply** until you record an interview, an offer, a rejection, or a withdrawal with its date under **Outcome**. You can remove a wrong entry so the one before it counts again. The list shows the latest outcome alongside the day you applied. An interview date can be in the future, and app-ply does not remind you of it.
10. **Keep notes:** every application has a **Notes** field for names, calls, and interview details. It saves as you type, keeps line breaks, is included in backups, and is never sent to the AI.

**Your data lives inside the extension. Removing the extension from Chrome deletes it.** Download a backup now and then (Settings, Your data). A **Not backed up** button at the top of every page appears when you have changes that are not in a backup and you have never made one, or the last one is more than a week old. The same file moves your data to another computer. It is not encrypted.

Your backup holds your certificates and the kept copies of what you sent too. Every other PDF is not stored: app-ply keeps the text and makes the PDF again when you download it.

### Update

```sh
pnpm build
pnpm helper:install
```

Then press the reload button of app-ply on `chrome://extensions`, and reopen any app-ply tab. Do this right after building: an open tab can miss files that the build has replaced. Your data stays.

Run `pnpm helper:install` again after updating Node.js or moving this folder. It stores where Node.js and the AI tools are.

### Chrome from Flatpak

Flatpak keeps Chrome apart from the rest of your computer, so it cannot start the helper on its own. `pnpm helper:install` notices this Chrome and writes two more files into `~/.var/app/com.google.Chrome/config/google-chrome/NativeMessagingHosts`: `app.app_ply.helper.json`, and `app-ply-helper`, which starts the helper outside the sandbox. Chrome also needs your permission once, to start programs outside its sandbox (`--talk-name`) and to read the extension's folder (`--filesystem`). Run this in the app-ply folder, then close Chrome completely and open it again:

```sh
flatpak override --user --talk-name=org.freedesktop.Flatpak --filesystem="$PWD/dist/extension:ro" com.google.Chrome
```

**This weakens the sandbox:** with this permission, Chrome can start any program on your computer, not only the helper. To keep the sandbox closed, use Chrome from Google's own package instead. To take the permissions back, see [Remove](#remove).

To make PDFs, the helper also needs Google Chrome or Chromium installed outside Flatpak, such as from Google's own package. It cannot print with the Flatpak one.

### Move from the version before the extension

Download a backup in the old app (Settings, Backup), then restore it in the extension's Settings.

### Remove

Download a backup if you want to keep your data. Run `pnpm helper:remove`, then remove app-ply on `chrome://extensions`. With Chrome from Flatpak, also take back both permissions, in the app-ply folder:

```sh
flatpak override --user --no-talk-name=org.freedesktop.Flatpak --nofilesystem="$PWD/dist/extension" com.google.Chrome
```

### What the extension may do

| Permission | Why |
|---|---|
| Communicate with a program on your computer (`nativeMessaging`) | Starts the helper |
| Unlimited storage (`unlimitedStorage`) | Chrome does not clear your data when the disk is full |

It has no access to the websites you visit.

## Development

| Command | What it does |
|---|---|
| `pnpm build` | Build the extension and the helper into `dist/` |
| `pnpm helper:install`, `pnpm helper:remove` | Tell Chrome where the helper is, or take that back |
| `pnpm lint` | Check formatting and lint rules |
| `pnpm check` | Generate the translations and check types |
| `pnpm test:coverage` | Run the unit and security tests |
| `pnpm test:e2e` | Run the browser, screenshot, and accessibility tests |

Before the first browser test, run `pnpm exec playwright install chromium`. The tests build into `e2e/.dist`, so they do not touch the extension you use. No test calls a real AI: they use the stand-in tools in `e2e/bin`. Interface texts are in `messages/en.json`.

## Status

Pre-release. Setup, profile, job search, analysis, applications, cover letters, CVs, and backup work. The AI can be Claude or Gemini. app-ply does not fill in application forms yet.

## Project docs

- [CHANGELOG.md](CHANGELOG.md): what changed, and when.
- [DECISIONS.md](DECISIONS.md): why the project is built this way, including what was rejected.
- [docs/security.md](docs/security.md): how app-ply handles postings with hidden instructions, and how that is checked.
- [docs/spikes/cli-bridge.md](docs/spikes/cli-bridge.md): how the app runs Claude Code and the Antigravity CLI safely, and what was tested.
- [docs/spikes/pdf.md](docs/spikes/pdf.md): how the app prints PDFs safely, and what was tested.
- [docs/spikes/extension.md](docs/spikes/extension.md): how the extension and its helper work together, and what was tested.
