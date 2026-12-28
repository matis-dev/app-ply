<script module lang="ts">
	import { invalidate } from '$app/navigation';
	import { SvelteMap } from 'svelte/reactivity';
	import { pagesToSend } from '#lib/documents/edit.ts';
	import { makeSentFiles } from '#lib/documents/sent.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { ApplicationRecord } from '#lib/schemas.ts';
	import { getPhoto, getRecord, saveSent } from '#lib/storage/db.ts';
	import { notify } from '#lib/ui/notifications.svelte.ts';

	/** The run that builds each application's sent PDFs. Survives switching to another application. */
	const making = new SvelteMap<string, symbol>();
	let copyProblem = $state<{ id: string; code: ErrorCode }>();
	let viewing: string | undefined;

	async function makeCopies(id: string, source?: { record: ApplicationRecord; photo?: string }) {
		if (making.has(id)) return;
		if (copyProblem?.id === id) copyProblem = undefined;
		const run = Symbol();
		making.set(id, run);
		// After marking, `applied_saved` was just announced; the progress line is enough.
		if (!source) notify(m.sent_making());
		try {
			const [target, photo] = source
				? [source.record, source.photo]
				: await Promise.all([getRecord(id), getPhoto()]);
			if (!target || target.status !== 'applied' || !pagesToSend(target, photo).length) {
				if (viewing === id) await invalidate('app-ply:records');
				return;
			}
			const made = await makeSentFiles(target, photo);
			// Undone meanwhile: these files show what was there before, so they are dropped.
			if (making.get(id) !== run) return;
			if (!made.ok) {
				if (viewing === id) copyProblem = { id, code: made.code };
				return;
			}
			const saved = await saveSent(id, made.data);
			if (saved) {
				await invalidate('app-ply:records');
				if (viewing === id) notify(m.sent_saved());
			} else if (viewing === id) {
				await invalidate('app-ply:records');
			}
		} catch {
			if (viewing === id && making.get(id) === run) copyProblem = { id, code: 'storage' };
		} finally {
			if (making.get(id) === run) making.delete(id);
		}
	}
</script>

<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { followUp } from '#lib/follow-up.ts';
	import { formatDay, today } from '#lib/format.ts';
	import { sameJobElsewhere } from '#lib/jobs.ts';
	import { nextStep } from '#lib/next-step.ts';
	import { addOutcome, removeOutcome } from '#lib/outcomes.ts';
	import { askedItems } from '#lib/posting-facts.ts';
	import type { Outcome } from '#lib/schemas.ts';
	import {
		deleteRecord,
		getSent,
		undoApplied,
		updateRecord,
		type RecordChange
	} from '#lib/storage/db.ts';
	import AnalyseAgain from '#lib/ui/AnalyseAgain.svelte';
	import AnalysisFacts from '#lib/ui/AnalysisFacts.svelte';
	import AnalysisSheet from '#lib/ui/AnalysisSheet.svelte';
	import ApplicationViews from '#lib/ui/ApplicationViews.svelte';
	import FollowUpSection from '#lib/ui/FollowUp.svelte';
	import NotesSection from '#lib/ui/Notes.svelte';
	import OutcomeSection from '#lib/ui/Outcome.svelte';
	import PostingAsksFor from '#lib/ui/PostingAsksFor.svelte';
	import Problem from '#lib/ui/Problem.svelte';
	import SameJobNotice from '#lib/ui/SameJobNotice.svelte';
	import SentFiles from '#lib/ui/SentFiles.svelte';

	let { data }: PageProps = $props();
	let dialog = $state<HTMLDialogElement>();
	let undoDialog = $state<HTMLDialogElement>();
	let undoLost = $state({ files: false, outcomes: false });
	let problem = $state<ErrorCode>();
	let day = $state(today());
	let nextTitle = $state<HTMLElement>();

	/** The id alone, so that reloading the same application clears nothing. */
	const openId = $derived(data.record?.id);
	$effect(() => {
		const id = openId;
		viewing = id;
		problem = undefined;
		return () => {
			if (viewing === id) viewing = undefined;
			if (copyProblem?.id === id) copyProblem = undefined;
		};
	});

	function nextAppliedText(due: boolean, step: ReturnType<typeof nextStep>) {
		if (due) return m.next_follow_up();
		return step === 'done' ? m.next_done() : m.next_wait();
	}

	async function markApplied(id: string, appliedAt: string) {
		problem = undefined;
		try {
			const stored = await updateRecord(id, { status: 'applied', appliedAt });
			await invalidateAll();
			// The button that was pressed is gone, so the focus goes to what changed.
			nextTitle?.focus();
			if (!stored) return;
			notify(m.applied_saved());
			if (pagesToSend(stored, data.photo).length) {
				void makeCopies(id, { record: stored, photo: data.photo });
			}
		} catch {
			problem = 'storage';
		}
	}

	async function changeApplied(
		id: string,
		change: (record: ApplicationRecord) => RecordChange | undefined,
		savedMessage: string
	): Promise<boolean> {
		problem = undefined;
		try {
			const stored = await updateRecord(id, (record) =>
				record.status === 'applied' ? change(record) : undefined
			);
			await invalidateAll();
			if (!stored) {
				nextTitle?.focus();
				return false;
			}
			notify(savedMessage);
			return true;
		} catch {
			problem = 'storage';
			return false;
		}
	}

	const saveFollowUp = (id: string, next: string | null) =>
		changeApplied(
			id,
			(record) => (record.outcomes?.length ? undefined : { followUpOn: next }),
			next ? m.follow_next({ date: formatDay(next) }) : m.follow_cleared()
		);

	async function undo(id: string) {
		undoDialog?.close();
		problem = undefined;
		if (copyProblem?.id === id) copyProblem = undefined;
		try {
			const stored = await undoApplied(id);
			// A run still going must not save over what is made after marking again.
			making.delete(id);
			await invalidateAll();
			// The button that was pressed is gone, so the focus goes to what changed.
			nextTitle?.focus();
			if (stored) notify(m.applied_undone());
		} catch {
			problem = 'storage';
		}
	}

	/** Asks when there are files or outcomes to lose. Read now: another tab may have saved them meanwhile. */
	async function requestUndo(id: string) {
		problem = undefined;
		try {
			const [sent, stored] = await Promise.all([getSent(id), getRecord(id)]);
			if (viewing !== id) return;
			const files = !!sent;
			const outcomes = !!stored?.outcomes?.length;
			if (!files && !outcomes) return await undo(id);
			undoLost = { files, outcomes };
			undoDialog?.showModal();
			// Show what is stored now, in case another tab changed it.
			await invalidate('app-ply:records');
		} catch {
			problem = 'storage';
		}
	}

	async function remove(id: string) {
		dialog?.close();
		problem = undefined;
		try {
			await deleteRecord(id);
			await goto(resolve('/records'), { invalidateAll: true });
			notify(m.record_deleted());
		} catch {
			problem = 'storage';
		}
	}
</script>

<svelte:head>
	<title>{data.record?.analysis.company.name ?? m.record_missing()} · {m.app_name()}</title>
</svelte:head>

{#if data.record}
	{const { id, analysis, appliedAt } = $derived(data.record)}
	{const elsewhere = $derived(sameJobElsewhere(data.record, data.records))}
	{const asks = $derived(askedItems(analysis))}
	{const step = $derived(nextStep(data.record))}
	{const reminder = $derived(followUp(data.record))}
	{const against = $derived(analysis.verdict.recommendation === 'skip')}
	{const hasDocuments = $derived(pagesToSend(data.record, data.photo).length > 0)}
	{const isMaking = $derived(making.has(id))}
	{const sentProblem = $derived(copyProblem?.id === id ? copyProblem.code : undefined)}
	{const letter = $derived(
		resolve('/records/[id]/[document=documentType]', { id, document: 'letter' })
	)}
	{const cv = $derived(resolve('/records/[id]/[document=documentType]', { id, document: 'cv' }))}
	<div class="pane stack">
		<ApplicationViews {id} />
		<div class="group">
			<h1 tabindex="-1">{analysis.company.name}</h1>
			<p class="lead">{analysis.role.title}</p>
		</div>
		{#if elsewhere}<SameJobNotice record={elsewhere} />{/if}
		{#key id}
			<AnalyseAgain
				record={data.record}
				profile={data.profile}
				settings={data.settings}
				lookUpCompany={data.lookUpCompany}
			/>
		{/key}
		<AnalysisSheet record={data.record} />
	</div>
	<aside class="pane details stack">
		{#if problem}<Problem code={problem} />{/if}
		<section class="group">
			<h2 tabindex="-1" bind:this={nextTitle}>{m.next_title()}</h2>
			{#if step === 'letter'}
				<p>{against ? m.next_skip() : m.next_letter()}</p>
				<div class="row">
					<a class={['button', { primary: !against }]} href={letter}>{m.doc_write_letter()}</a>
				</div>
			{:else if step === 'cv'}
				<p>{m.next_cv()}</p>
				<div class="row"><a class="button primary" href={cv}>{m.doc_write_cv()}</a></div>
			{:else if step === 'send'}
				<p>{m.next_send()}</p>
				<div class="row">
					<a class="button" href={letter}>{m.next_open_letter()}</a>
					<a class="button" href={cv}>{m.next_open_cv()}</a>
				</div>
			{:else if appliedAt}
				<p>
					{m.applied_text({ date: formatDay(appliedAt) })}
					{nextAppliedText(!!reminder?.due, step)}
				</p>
				<div class="row">
					<button type="button" onclick={() => void requestUndo(id)}>{m.applied_undo()}</button>
				</div>
			{/if}
		</section>
		{#if reminder}
			{#key id}
				<FollowUpSection
					day={reminder.day}
					due={reminder.due}
					onsave={(next: string | null) => saveFollowUp(id, next)}
				/>
			{/key}
		{/if}
		{#if appliedAt}
			{#key id}
				<OutcomeSection
					outcomes={data.record.outcomes ?? []}
					onadd={(entry: Outcome) =>
						changeApplied(
							id,
							(record) => ({ outcomes: addOutcome(record.outcomes, entry) }),
							m.outcome_saved()
						)}
					onremove={(entry: Outcome) =>
						changeApplied(
							id,
							(record) => ({ outcomes: removeOutcome(record.outcomes, entry) }),
							m.outcome_removed()
						)}
				/>
			{/key}
		{/if}
		{#if appliedAt && (data.sent || isMaking || hasDocuments)}
			<SentFiles
				sent={data.sent}
				making={isMaking}
				problem={sentProblem}
				onretry={() => void makeCopies(id)}
			/>
		{/if}
		{#if !appliedAt}
			<section class="group">
				<h2>{m.applied_title()}</h2>
				<p class="hint" id="applied-hint">
					{m.applied_hint()}{#if hasDocuments}
						{m.applied_copy()}{/if}
				</p>
				<label for="applied">{m.applied_date()}</label>
				<div class="row">
					<input
						id="applied"
						type="date"
						max={today()}
						bind:value={day}
						aria-describedby="applied-hint"
					/>
					<button
						type="button"
						class={{ primary: step === 'send' }}
						disabled={!day}
						onclick={() => markApplied(id, day)}
					>
						{m.applied_mark()}
					</button>
				</div>
			</section>
		{/if}
		{#key id}
			<NotesSection {id} initial={data.record.notes} />
		{/key}
		<PostingAsksFor items={asks} />
		<section class="stack facts">
			<h2>{m.facts_title()}</h2>
			<AnalysisFacts record={data.record} />
		</section>
		<div class="row">
			<button type="button" class="danger" onclick={() => dialog?.showModal()}>
				{m.record_delete()}
			</button>
		</div>
	</aside>
	<dialog bind:this={undoDialog} aria-labelledby="undo-title">
		<div class="stack">
			<h2 id="undo-title">{m.applied_undo_title()}</h2>
			<p>
				{[
					undoLost.files && m.sent_undo_text(),
					undoLost.outcomes && m.outcome_undo_text(),
					m.applied_undo_text()
				]
					.filter(Boolean)
					.join(' ')}
			</p>
			<div class="row">
				<button type="button" onclick={() => undoDialog?.close()}>{m.applied_keep()}</button>
				<button type="button" class="danger" onclick={() => undo(id)}>
					{m.applied_undo_confirm()}
				</button>
			</div>
		</div>
	</dialog>
	<dialog bind:this={dialog} aria-labelledby="delete-title">
		<div class="stack">
			<h2 id="delete-title">{m.record_delete_title({ name: analysis.company.name })}</h2>
			<p>{m.record_delete_text()}</p>
			<div class="row">
				<button type="button" onclick={() => dialog?.close()}>{m.record_keep()}</button>
				<button type="button" class="danger" onclick={() => remove(id)}>{m.record_delete()}</button>
			</div>
		</div>
	</dialog>
{:else}
	<div class="pane stack wide">
		<h1 tabindex="-1">{m.record_missing()}</h1>
		<p>{m.record_missing_text()}</p>
	</div>
{/if}

<style>
	.row input {
		width: auto;
	}
	.facts {
		gap: var(--space-3);
	}
</style>
