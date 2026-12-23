# Spike: making a PDF with the installed Chrome

Tested 2026-12-21 with Google Chrome 159 on Linux and made-up text. Used by `src/lib/server/render-pdf.ts`.

## Works

- A Svelte component with `<svelte:options css="injected" />`, rendered with `render()` from `svelte/server`, carries its styles in `head`. Text props are escaped.
- Fonts and photo embed as `data:` addresses.
- About 1 to 2 seconds per page. It also works while the owner's own Chrome is open, because each run gets its own profile folder.
- The PDF is A4, tagged, and takes its title from `<title>`. All text can be extracted, Polish letters included.
- Paths can be relative to the working folder, so everything stays in one temporary folder.
- Killing the process after 150 ms and 400 ms left no Chrome process running.

## Page policy

`default-src 'none'; img-src data:; font-src data:; style-src 'unsafe-inline'`, set in a `<meta>` tag. Each check also ran without the policy, to prove that the attack works:

| Hostile content | Without the policy | With it |
|---|---|---|
| Inline script | ran | blocked |
| Image from a local web server | requested | not requested |
| Image from a `file:` address | shown in the PDF | blocked, only a placeholder icon |
| `file:` page in an `<iframe>` | its text was in the PDF | blocked |

The Chrome sandbox stays on. `--no-sandbox` was never needed.

## Limits

- **No German hyphenation.** Chrome downloads its dictionaries into the profile, and a new profile has none. The templates turn hyphenation off, so the preview and the PDF break lines the same way. The owner's original letter is not hyphenated either.
- **`filter: drop-shadow` turns text into an image**, and that text is then missing from the PDF. Shadows are drawn as gradients.
- The variable font is embedded as Type 3. Extraction works; some strict PDF tools may not like it.
- Text that is too long makes a second page, unless the template cuts it off. The app checks the fit before printing, and the helper refuses a PDF that is not exactly one page, unless it is a CV that may have more.
- **Several pages (tested 2026-12-23, Chrome 159 and Chromium 161).** The templates break a long CV themselves, with `column-height` and `column-wrap: wrap`, one column per sheet. The printed page is an `inline-block`, so Chrome cuts it at each A4 edge as it is. As a normal block, it was laid out again for paper, and further pages lost their top margin.
