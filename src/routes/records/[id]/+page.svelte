<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import type { ErrorCode } from '#lib/errors.ts';
	import { formatDay, today } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { deleteRecord, updateRecord } from '#lib/storage/db.ts';
	import AnalysisSheet from '#lib/ui/AnalysisSheet.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	let dialog = $state<HTMLDialogElement>();
	let problem = $state<ErrorCode>();
	let day = $state(today());

	async function setApplied(id: string, appliedAt?: string) {
		problem = undefined;
		try {
			const status = appliedAt ? 'applied' : 'considering';
			const stored = await updateRecord(id, { status, appliedAt });
			await invalidateAll();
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
	<title>{data.record?.analysis.company.name ?? m.record_missing()} · apply</title>
</svelte:head>

{#if data.record}
	{const { id, analysis, appliedAt, documents } = $derived(data.record)}
	<div class="stack">
		{#if problem}<Problem code={problem} />{/if}
		<div class="row actions">
			<a class="button" href={resolve('/documents/[id]', { id })}>
				{documents ? m.record_documents_open() : m.record_documents()}
			</a>
			{#if appliedAt}
				<p>{m.applied_text({ date: formatDay(appliedAt) })}</p>
				<button type="button" onclick={() => setApplied(id)}>{m.applied_undo()}</button>
			{:else}
				<label for="applied">{m.applied_date()}</label>
				<input id="applied" type="date" max={today()} bind:value={day} />
				<button type="button" disabled={!day} onclick={() => setApplied(id, day)}>
					{m.applied_mark()}
				</button>
			{/if}
		</div>
		<AnalysisSheet record={data.record} />
		<div class="row">
			<button type="button" onclick={() => dialog?.showModal()}>{m.record_delete()}</button>
		</div>
	</div>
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
	<p>{m.record_missing()}</p>
{/if}

<style>
	.actions input {
		width: auto;
	}
</style>
