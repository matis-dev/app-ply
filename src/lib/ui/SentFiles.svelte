<script lang="ts">
	import { download } from '../download';
	import type { ErrorCode } from '../errors';
	import { formatDate } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import type { SentFile, SentFiles } from '../schemas';
	import Problem from './Problem.svelte';

	type Props = {
		sent?: SentFiles;
		making: boolean;
		problem?: ErrorCode;
		onretry: () => void;
	};
	let { sent, making, problem, onretry }: Props = $props();
	let heading = $state<HTMLElement>();
	let urls = $state.raw<Map<SentFile, string>>(new Map());

	/** Fixed PDF type: stored bytes must never open as an HTML page of the extension. */
	const toPdf = (bytes: Uint8Array) =>
		new Blob([new Uint8Array(bytes)], { type: 'application/pdf' });

	$effect(() => {
		const next = new Map(
			(sent?.files ?? []).map((file) => [file, URL.createObjectURL(toPdf(file.bytes))])
		);
		urls = next;
		return () => {
			for (const url of next.values()) URL.revokeObjectURL(url);
		};
	});

	function retry() {
		// The button disappears while the files are made, so focus moves to the section heading.
		heading?.focus();
		onretry();
	}
</script>

<section class="group" aria-busy={making || undefined}>
	<h2 tabindex="-1" bind:this={heading}>{m.sent_title()}</h2>
	{#if making}
		<p>{m.sent_making()}</p>
		<div class="progress"></div>
	{:else if sent}
		<p class="hint">{m.sent_text({ date: formatDate(sent.savedAt) })}</p>
		<ul>
			{#each sent.files as file (file.type)}
				{const label = $derived(file.type === 'letter' ? m.doc_letter() : m.doc_cv())}
				<li>
					<span class="name">{label}</span>
					<div class="row">
						<a class="button" href={urls.get(file)} target="_blank" rel="external noreferrer">
							{m.sent_open()}
							<span class="visually-hidden">{label} ({m.sent_new_tab()})</span>
						</a>
						<button type="button" onclick={() => download(toPdf(file.bytes), file.name)}>
							{m.sent_download()} <span class="visually-hidden">{label}</span>
						</button>
					</div>
				</li>
			{/each}
		</ul>
	{:else}
		{#if problem}<Problem code={problem} />{/if}
		<div class="notice careful group">
			<p>{m.sent_missing()}</p>
			<div class="row">
				<button type="button" onclick={retry}>{m.sent_retry()}</button>
			</div>
		</div>
	{/if}
</section>

<style>
	ul {
		list-style: none;
		border-bottom: 1px solid var(--border);
	}
	li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		justify-content: space-between;
		align-items: center;
		padding: var(--space-3) 0;
		border-top: 1px solid var(--border);
	}
	.name {
		font-weight: 600;
	}
	a,
	button {
		position: relative; /* Keeps its hidden words inside it. */
	}
</style>
