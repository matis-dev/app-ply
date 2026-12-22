<script lang="ts">
	import { onDestroy } from 'svelte';
	import { z } from 'zod';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { post } from '#lib/api.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import { formatDate } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { analysisSchema, httpUrl, POSTING_MAX, type ApplicationRecord } from '#lib/schemas.ts';
	import { findRecordByUrl, saveDraft, saveRecord } from '#lib/storage/db.ts';
	import AnalysisSheet from '#lib/ui/AnalysisSheet.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';
	import Sheet from '#lib/ui/Sheet.svelte';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let url = $state(data.draft?.url ?? '');
	// svelte-ignore state_referenced_locally
	let text = $state(data.draft?.text ?? '');
	// svelte-ignore state_referenced_locally
	let interrupted = $state(data.draft?.running ?? false);
	let fetching = $state(false);
	let controller = $state<AbortController>();
	let fetchProblem = $state<ErrorCode>();
	let problem = $state<ErrorCode>();
	let result = $state<ApplicationRecord>();
	let earlier = $state<ApplicationRecord>();

	async function keepDraft(running = false) {
		try {
			await saveDraft({ url, text, running });
		} catch {
			problem = 'storage';
		}
	}

	async function lookForEarlier() {
		earlier = url ? await findRecordByUrl(url).catch(() => undefined) : undefined;
	}
	void lookForEarlier();

	async function fetchPosting() {
		fetching = true;
		fetchProblem = undefined;
		notify(m.analyse_fetching());
		const reply = await post('/api/posting/fetch', { url }, z.string());
		fetching = false;
		if (reply.ok) {
			text = reply.data;
			notify(m.analyse_fetched());
			await keepDraft();
		} else fetchProblem = reply.code;
	}

	async function analyse(event?: SubmitEvent) {
		event?.preventDefault();
		const run = (controller = new AbortController());
		problem = undefined;
		interrupted = false;
		result = undefined;
		notify(m.analyse_running());
		await keepDraft(true);
		const posting = text;
		const link = httpUrl.safeParse(url).data;
		const reply = await post(
			'/api/ai/analyse',
			{ settings: data.settings, profile: data.profile?.markdown, posting },
			analysisSchema,
			run.signal
		);
		// The page was left: the draft stays marked as running, so coming back offers "Run again".
		if (controller !== run) return;
		controller = undefined;
		if (!reply.ok) {
			problem = reply.code;
			await keepDraft();
			return;
		}
		const record: ApplicationRecord = {
			id: crypto.randomUUID(),
			createdAt: new Date().toISOString(),
			status: 'considering',
			...(link && { url: link }),
			postingText: posting,
			analysis: reply.data
		};
		result = record;
		try {
			await saveRecord(record);
			await saveDraft({ url: '', text: '', running: false });
			notify(m.analyse_done());
		} catch {
			problem = 'storage';
		}
	}

	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

<svelte:head><title>{m.nav_analyse()} · apply</title></svelte:head>

<div class="stack">
	<h1 tabindex="-1">{m.nav_analyse()}</h1>
	<div class="panes">
		<form class="stack" onsubmit={analyse}>
			{#if !data.profile}
				<p>
					{m.analyse_no_profile()}
					<a href={resolve('/profile')}>{m.analyse_no_profile_link()}</a>
				</p>
			{/if}
			<div class="field">
				<label for="url">{m.analyse_url()}</label>
				<input
					id="url"
					type="url"
					maxlength="4000"
					bind:value={url}
					oninput={() => keepDraft()}
					onchange={lookForEarlier}
				/>
				<div class="row">
					<button type="button" onclick={fetchPosting} disabled={!url || fetching || !!controller}>
						{fetching ? m.analyse_fetching() : m.analyse_fetch()}
					</button>
				</div>
			</div>
			{#if fetchProblem}<Problem code={fetchProblem} />{/if}
			{#if earlier && earlier.id !== result?.id}
				<p class="earlier">
					{m.analyse_earlier({ date: formatDate(earlier.createdAt) })}
					<a href={resolve('/records/[id]', { id: earlier.id })}>{m.analyse_earlier_link()}</a>
				</p>
			{/if}
			<div class="field">
				<label for="text">{m.analyse_text()}</label>
				<textarea
					id="text"
					rows="18"
					maxlength={POSTING_MAX}
					bind:value={text}
					oninput={() => keepDraft()}
					readonly={!!controller}
					aria-describedby="text-hint"></textarea>
				<p class="hint" id="text-hint">{m.analyse_text_hint()}</p>
			</div>
			<div class="row">
				<button
					class="primary"
					disabled={!data.profile || !text.trim() || fetching || !!controller}
				>
					{interrupted ? m.run_again() : m.analyse_run()}
				</button>
				{#if controller}
					<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
				{/if}
			</div>
		</form>

		<div class="stack">
			{#if problem}
				<Problem code={problem}>
					{#if problem !== 'storage'}
						<button type="button" onclick={() => analyse()}>{m.run_again()}</button>
					{/if}
				</Problem>
			{/if}
			{#if result}
				<AnalysisSheet record={result} />
			{:else if controller}
				<Sheet title={m.analyse_running()} busy>
					<div class="progress"></div>
					<p>{m.analyse_running_hint()}</p>
				</Sheet>
			{:else if !problem}
				<Sheet title={interrupted ? m.analyse_interrupted() : m.analyse_empty()}>
					<p>{interrupted ? m.analyse_interrupted_hint() : m.analyse_empty_hint()}</p>
				</Sheet>
			{/if}
		</div>
	</div>
</div>

<style>
	.earlier {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--warning);
	}
	.progress {
		height: 3px;
		background: linear-gradient(var(--text) 0 0) 0 0 / 30% 100% no-repeat var(--border);
		animation: slide 1.6s ease-in-out infinite alternate;
	}
	@keyframes slide {
		to {
			background-position: 100% 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.progress {
			animation: none;
		}
	}
</style>
