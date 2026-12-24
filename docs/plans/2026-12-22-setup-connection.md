# Plan: Choose the provider and check its connection in one step

## Context
Setup has three steps: provider, connection, model. The connection step holds one sentence and one button, so it costs a screen without adding a decision. Claude Code is also preselected, although the owner has not chosen anything yet.

## Goals (from the owner's request)
1. On a first visit no provider is selected.
2. Choosing a provider opens a panel in the same step, where the connection is checked.
3. The separate connection step is gone.

## Done When (each one checked in the running app)
- A first visit shows "Step 1 of 2: AI provider", two unselected providers, no connection panel, and a disabled Next.
- Choosing a provider shows "Check that … is installed and logged in on this computer." and Check connection, in the same step. Next stays disabled.
- A successful check enables Next, and keyboard focus does not jump to the heading.
- A failed check shows the problem in the panel, and Check again works there.
- Choosing the other provider clears the result and disables Next, also when a check is still running. The late result of the first check changes nothing.
- Next leads to "Step 2 of 2: Model and effort". Back returns with the provider still selected and connected.
- Settings works as before.

## Ask Before
- Starting the check automatically when a provider is chosen (see Alternative).
- Any change to stored data, or a new dependency.

## Approach
**Recommended:** Setup keeps its form and becomes two steps. `settings` starts as the saved settings or empty. Once a provider is chosen, the existing `Connection` component appears below the provider hint, inside `{#key settings.provider}` as Settings already does (`src/routes/settings/+page.svelte:49`).

**Alternative:** check automatically on choice. It saves one more click, but arrow keys select radio buttons as they move, so walking through the list would start a check for each provider. The owner also described checking as their own action.

**Tradeoff:** this removes one screen for everyone. The number of clicks drops from five to four for Gemini. For Claude it stays at four, because choosing the provider replaces the Next that a preselected Claude allowed.

## Files to Modify
- `src/lib/ui/ProviderField.svelte`: `settings` may be undefined, so no radio button is checked
- `src/lib/ui/Connection.svelte`: a check that is still running is cancelled when the component goes away
- `src/routes/setup/+page.svelte`: two steps, nothing preselected, the connection panel in step 1
- `e2e/fixtures.ts`: `answer` can hold a reply back until the test releases it
- `e2e/setup.e2e.ts`: the first three tests follow the new flow, plus the new cases below
- `e2e/backup.e2e.ts:88-92`: choose Claude Code first, one Next fewer
- `e2e/extension.e2e.ts:102-104`: choose Claude Code instead of clicking Next
- `DECISIONS.md`: one new entry

## Files to Create
- None. The owner creates the new screenshot baselines.

## Reused Utilities (do not duplicate)
- `src/lib/ui/Connection.svelte`: the check, its states, and its messages
- `src/lib/ui/Problem.svelte`: shows a failure and takes focus
- `src/lib/api.ts`: `post` already accepts an `AbortSignal`; aborting also stops the helper
- `onDestroy`, as used for cleanup in `src/routes/+page.svelte:99`
- `messages/en.json`: every text needed exists. `setup_connection` stays, because Settings uses it.

## Design Notes
- Direction: unchanged, a wizard in the existing visual style. Visitor mode: Operate.
- Order in step 1: providers, hint, connection panel, Next. The panel is a plain section without its own frame, because `Problem` already draws one.
- Grey paths: nothing chosen, not checked, checking, connected, not installed, logged out, helper missing or outdated, provider changed during a check, storage failure on finish.
- If Setup is opened when settings already exist, the saved provider is selected and the panel is open.

## Trust Boundaries
Crosses none. The `check` request, its validation, and the helper stay as they are.

## Accessibility Contract
- Pattern: the native radio group in its `<fieldset>`, and native buttons.
- Keyboard: Tab enters the group. With nothing selected, Space selects the focused provider and arrows select the next one. Tab then reaches Check connection, then Next once it is enabled.
- Focus when the panel appears: stays on the radio button, so arrow keys keep working. When the provider changes: the same.
- Announced: the sentence in the panel, through an `aria-live="polite"` container that exists before the choice. It holds only that sentence and has no `role="status"`, because the page already has one status region for results. A failure takes focus in `Problem`, as today.
- Focus after a successful check: must not move to the heading. The heading's attachment in Setup reads `connected`. In step 1 it would therefore run again when the check succeeds and take focus. Read it with `untrack`.
- Target size: unchanged.

## Change-Propagation Surface
- Shared component `ProviderField` → used by Setup and Settings. Settings always passes a value and needs no edit.
- Shared component `Connection` → used by Setup and Settings. Settings gains the cancelling too.
- Flow through Setup → the three e2e files above. `seed` in `e2e/fixtures.ts:111` only waits for the page heading and is unaffected.
- Verification: `pnpm check` for the components; `grep -rn "of 3\|#/setup" e2e` for the flows.

## Model Routing Summary
| Step | Tier | Effort | Reason |
|---|---|---|---|
| 1 | Standard | high | Focus and a running check interact |
| 2 | Standard | low | One entry in a fixed format |

One tier throughout, so there is no switch.

## Step-by-Step Changes
1. `[SWITCH MODEL → Standard]` **Merge the two steps**: the three Svelte files and the three e2e files `[VISUAL]` `[A11Y]`
   - Model: **Standard**, effort high: focus handling and cancelling
   - Tests, all in `e2e/setup.e2e.ts` unless named:
     - first visit: no radio button checked, no Check connection button, Next disabled; `inspect('setup-provider')`
     - by keyboard: choose, focus stays on the radio button, check, focus is not on the heading, Tab reaches Next; `inspect('setup-connected')`, new
     - Back from step 2 focuses the heading and keeps provider and connection
     - missing and logged-out tool: same assertions as today, without the first Next
     - after a successful Claude check, choosing Gemini disables Next until Gemini is checked
     - a Claude check is held, Gemini is chosen, the reply is released: Next stays disabled and no "Claude Code is connected." appears
     - `backup.e2e.ts` and `extension.e2e.ts`: same assertions, new path through Setup
   - No unit tests: no logic in `.ts` files under `src/lib` changes.
2. **Record the decision** in `DECISIONS.md`: the connection is checked in the provider step, and nothing is preselected
   - Model: **Standard** *(no switch)*, effort low
   - Tests: none, text only. `README.md:37` stays correct as written.

## Verification Steps (commands, in order)
1. `pnpm lint`
2. `pnpm check`
3. `pnpm test:coverage`
4. `APP_PLY_DIST=<scratch folder> pnpm build`, so that the extension in use is not replaced
5. `pnpm test:e2e` (includes screenshots and accessibility)

## Manual Final Stage (NOT automated)
- Expected screenshot differences, light and dark: `setup-provider`, `setup-not-installed`, `setup-no-helper`, `setup-model`. New: `setup-connected`. Any other difference is a defect.
- The owner reviews them in `playwright-report/` and, if they are right, runs `pnpm test:e2e --update-snapshots`.
- The owner runs `pnpm build` and reloads apply on `chrome://extensions`. The helper does not change.
- The implementer never runs `git add`, `git commit`, or `git push`, never skips hooks, and never updates baselines.

## Out of Scope
- Moving model and effort into the same step
- The layout of Settings
- New texts, providers, or models

## Risks & Open Questions
- The working tree already holds the uncommitted Gemini work, which touches the same files and baselines. Committing it first keeps the two changes apart.
- The heading taking focus after a check is concluded from the code, not yet observed. The keyboard test covers it.
- `bind:settings` in Settings, with a type that now allows undefined, should pass `pnpm check`. If it does not, Settings uses a function binding, as Setup does today.

> **Awaiting approval before implementation. Do not proceed until the user confirms.**
