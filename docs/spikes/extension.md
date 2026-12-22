# Spike: the tool as a Chrome extension with a local helper

Tested 2026-12-22 on Linux with made-up people and text, in Playwright's Chromium 159 and 161. The PDF was printed by the installed Chrome 159. The finished extension and helper were then tried in the installed Chrome 159.0.8154.112 with a throwaway profile and `/usr/bin:/bin` as the search path: login check, a real letter (11.6 s), a revision (7.0 s), and a one-page PDF (1.1 s), without errors.

## The whole chain

- The icon opens the tool in a tab. A second click goes back to that tab; `runtime.getContexts` finds it without the `tabs` permission.
- A real letter (Haiku, low effort) through extension, helper, and Claude Code took 10.6 s. Its PDF took 1.3 s, had one page, and its text could be extracted.
- PNG export and reading a CV PDF work inside the extension under its page policy. pdf.js needs no exception.
- The page policy blocked a connection to an outside address.
- Nothing stayed behind: no helper process and no temporary folder.

## Helper

- Chrome starts it for each connection and talks to it through stdin and stdout: four length bytes, then JSON.
- One message from the helper may hold 1 MB at most, so replies are sent in parts. 3 MB took 0.13 to 0.15 s.
- When the page disconnects or its tab closes, stdin closes. The process was still running 1.5 s later and was ended from outside before 2 s. Cleaning up has to be quick.
- A missing helper gives "Specified native messaging host not found."
- A Chrome started from the desktop may not have the terminal's search path, and Node can sit in a version manager's folder. The start script therefore holds the full path of Node and the search path.

## SvelteKit as extension pages

- Needs `router.type: 'hash'` and no server files. Names may not start with `_`, so `appDir` is set.
- SvelteKit writes one inline script, which extension pages refuse. The adapter moves it to a file; it starts the app from there without changes.
- `page.url.pathname` no longer names the page. Use `page.route.id`.
- `navigator.storage.persisted()` returned false without the `unlimitedStorage` permission.

## Testing

- Playwright's small headless version cannot load extensions; `channel: 'chromium'` can.
- `Extensions.triggerAction` (DevTools protocol) clicks the icon. Wait until the background script has added its listener, or the click is lost.
- `page.route` cannot intercept the helper. Failures are played by the stand-in tools.

## For form filling (slice 4)

- A click on the icon gives access to that tab's site only. It lasts on the same site, ends on another, and returns with another click.
- A form in another site's frame is not covered. A click in the panel can open Chrome's permission question.
- A side panel can belong to one tab (`sidePanel.setOptions` with `tabId`).
- Filled values were noticed by a framework-style field, a PDF could be attached to an upload field, and fields in a shadow DOM were reachable.
