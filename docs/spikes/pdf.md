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
- **Two documents in one file (tested 2026-12-24).** The letter and the CV can be printed together: the page holds both, one after the other, and each looks as it does in its own file. This needs Chrome 145 or later, because of `column-wrap`.

## Adding certificates

Tested 2026-12-24 in Node 24 with `@cantoo/pdf-lib` 2.11.1, a letter-like file printed by the installed Chrome, and made-up or public PDFs. Used by `src/lib/pdf/certificates.ts`, which runs in the page, not in the helper.

- 15 ordinary PDFs with 1 to 93 pages looked the same before and after joining, compared pixel by pixel at 50 dpi. So did the pages in front of them. The title and the links of the first file stayed.
- A hostile PDF held scripts, page actions, a launch link, and an embedded file. Joined without cleaning, all of them were in the result. With cleaning, none was, and its visible signature and ticked box were still there.
- **Names cannot be trusted (added 2026-12-26).** Scripts and files listed as a font or a picture, or under a made-up name, came through the first version of the cleaning. It now also looks at what each object is. Fonts named like a script or a file are kept.
- Three scans of 9.5 MB each were joined in 0.2 seconds.
- **`extractPages` in `pdfjs-dist` is not used,** although it can join PDFs too: it copies scripts, page actions, and embedded files into the result and has no way to leave them out.
- **A file that was cut off can look complete.** Cut between two pages, it lost pages without an error, even in the strict mode of the package. So a file without `%%EOF` near its end is refused.
- **Layers, links, and digital signatures.** A layer that is switched off in a certificate can become visible, because that setting is lost. Links stop working. A digital signature stays visible but can no longer be verified.

## Keeping sent files

Tested 2026-12-26 with Chrome 159, the made-up long letter and CV from `tests/long.ts`, and two generated 800 × 1000 pictures:

| | Letter | CV |
|---|---|---|
| Without photo, all five templates | 57 to 90 KB | 108 to 166 KB |
| WebP photo, all five templates | 1.5 to 2.2 MB | 1.6 to 2.2 MB |
| JPEG photo, My design and Plain | 0.20 to 0.39 MB | 0.25 to 0.47 MB |

- Chrome unpacks WebP images when printing to PDF, whereas JPEG images stay compressed, so new photos are stored as JPEG on a white ground (`src/lib/photo.ts`).
- Printing the same text twice produces different bytes, so a kept file cannot be reproduced later and has to be stored as bytes.
- Opening a `blob:` URL with `target="_blank"` opens a PDF tab when its type is fixed to `application/pdf`; a `text/html` blob opens as an extension page, so `src/lib/ui/SentFiles.svelte` hardcodes `application/pdf`.
