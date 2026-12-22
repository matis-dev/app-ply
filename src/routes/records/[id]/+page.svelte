<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { deleteRecord } from '#lib/storage/db.ts';
	import AnalysisSheet from '#lib/ui/AnalysisSheet.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	let dialog = $state<HTMLDialogElement>();
	let problem = $state<ErrorCode>();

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
	{const { id, analysis } = $derived(data.record)}
	<div class="stack">
		{#if problem}<Problem code={problem} />{/if}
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
	dialog {
		max-width: min(30rem, calc(100vw - 2rem));
		padding: var(--space-6);
		background: var(--surface);
		border: 1px solid var(--border-control);
		color: var(--text);
	}
	dialog::backdrop {
		background: oklch(10% 0.01 270 / 0.6);
	}
	.danger {
		border-color: var(--danger);
		color: var(--danger);
	}
</style>
