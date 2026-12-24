<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import type { ErrorCode } from '#lib/errors.ts';
	import { formatDay, today } from '#lib/format.ts';
	import { nextStep } from '#lib/next-step.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { askedItems } from '#lib/posting-facts.ts';
	import { deleteRecord, updateRecord } from '#lib/storage/db.ts';
	import AnalysisFacts from '#lib/ui/AnalysisFacts.svelte';
	import AnalysisSheet from '#lib/ui/AnalysisSheet.svelte';
	import ApplicationViews from '#lib/ui/ApplicationViews.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import PostingAsksFor from '#lib/ui/PostingAsksFor.svelte';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	let dialog = $state<HTMLDialogElement>();
	let problem = $state<ErrorCode>();
	let day = $state(today());
	let nextTitle = $state<HTMLElement>();

	async function setApplied(id: string, appliedAt?: string) {
		problem = undefined;
		try {
			const status = appliedAt ? 'applied' : 'considering';
			const stored = await updateRecord(id, { status, appliedAt });
			await invalidateAll();
			// The button that was pressed is gone, so the focus goes to what changed.
			nextTitle?.focus();
			if (stored) notify(appliedAt ? m.applied_saved() : m.applied_undone());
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
	{const asks = $derived(askedItems(analysis))}
	{const step = $derived(nextStep(data.record))}
	{const against = $derived(analysis.verdict.recommendation === 'skip')}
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
				<p>{m.applied_text({ date: formatDay(appliedAt) })} {m.next_done()}</p>
				<div class="row">
					<button type="button" onclick={() => setApplied(id)}>{m.applied_undo()}</button>
				</div>
			{/if}
		</section>
		{#if !appliedAt}
			<section class="group">
				<h2>{m.applied_title()}</h2>
				<p class="hint" id="applied-hint">{m.applied_hint()}</p>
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
						onclick={() => setApplied(id, day)}
					>
						{m.applied_mark()}
					</button>
				</div>
			</section>
		{/if}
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
