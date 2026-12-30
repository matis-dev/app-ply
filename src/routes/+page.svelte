<script lang="ts">
	import { onDestroy } from 'svelte';
	import { z } from 'zod';
	import { goto, invalidateAll } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { analysedOn, analyse as runAnalysis } from '#lib/analyse.ts';
	import { post } from '#lib/api.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import { formatDate } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { httpUrl, POSTING_MAX, type ApplicationRecord } from '#lib/schemas.ts';
	import {
		findRecordByUrl,
		getProfile,
		saveDraft,
		saveLookUpCompany,
		saveRecord
	} from '#lib/storage/db.ts';
	import AnalysisSheet from '#lib/ui/AnalysisSheet.svelte';
	import { effortNames, modelNames } from '#lib/ui/model-names.ts';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let url = $state(data.draft?.url ?? '');
	// svelte-ignore state_referenced_locally
	let text = $state(data.draft?.text ?? '');
	// svelte-ignore state_referenced_locally
	let interrupted = $state(data.draft?.running ?? false);
	// svelte-ignore state_referenced_locally
	let lookUpCompany = $state(data.lookUpCompany);
	let fetchRun = $state<AbortController>();
	const fetching = $derived(!!fetchRun);
	let controller = $state<AbortController>();
	let researching = $state(false);
	let fetchProblem = $state<ErrorCode>();
	let problem = $state<ErrorCode>();
	/** Only set when it could not be saved. A saved analysis opens as an application. */
	let unsaved = $state<ApplicationRecord>();
	let earlier = $state<ApplicationRecord>();

	const missing = $derived.by(() => {
		if (!data.profile) return m.analyse_no_profile();
		return text.trim() ? undefined : m.analyse_wait();
	});
	const phase = $derived(researching ? m.analyse_researching() : m.analyse_running());
	const parts = [
		{ title: m.gets_verdict, text: m.gets_verdict_text },
		{ title: m.gets_fit, text: m.gets_fit_text },
		{ title: m.gets_hurdles, text: m.gets_hurdles_text },
		{
			title: m.gets_job,
			text: () => (lookUpCompany ? m.gets_job_text() : m.gets_job_text_posting())
		},
		{ title: m.gets_language, text: m.gets_language_text }
	];

	async function keepDraft(running = false) {
		try {
			await saveDraft({ url, text, running });
		} catch {
			problem = 'storage';
		}
	}

	async function keepLookUp() {
		try {
			await saveLookUpCompany(lookUpCompany);
		} catch {
			problem = 'storage';
		}
	}

	async function lookForEarlier() {
		earlier = url ? await findRecordByUrl(url).catch(() => undefined) : undefined;
	}
	void lookForEarlier();

	async function fetchPosting() {
		const run = (fetchRun = new AbortController());
		fetchProblem = undefined;
		notify(m.analyse_fetching());
		const reply = await post('posting', { url }, z.string(), run.signal);
		// The page was left: a late reply must not replace what was typed since.
		if (fetchRun !== run) return;
		fetchRun = undefined;
		if (reply.ok) {
			text = reply.data;
			notify(m.analyse_fetched());
			await keepDraft();
		} else fetchProblem = reply.code;
	}

	async function submit(event?: SubmitEvent) {
		event?.preventDefault();
		if (!data.settings || !data.profile) return;
		const run = (controller = new AbortController());
		problem = undefined;
		interrupted = false;
		unsaved = undefined;
		const lookUp = lookUpCompany;
		researching = lookUp;
		notify(lookUp ? m.analyse_researching() : m.analyse_running());
		await keepDraft(true);
		// Read now: another tab may have saved it after this page was opened.
		const profile = await getProfile().catch(() => {
			problem = 'storage';
		});
		if (controller !== run) return;
		if (!profile) {
			controller = undefined;
			await keepDraft();
			if (problem) return;
			await invalidateAll();
			notify(m.analyse_no_profile());
			return;
		}
		const posting = text;
		const link = httpUrl.safeParse(url).data;
		const reply = await runAnalysis(
			{ settings: data.settings, profile: profile.markdown, posting, lookUp },
			run.signal,
			() => {
				if (controller !== run) return;
				researching = false;
				notify(m.analyse_running());
			}
		);
		// The page was left: the draft stays marked as running, so coming back offers "Run again".
		if (controller !== run) return;
		controller = undefined;
		if (!reply.ok) {
			problem = reply.code;
			await keepDraft();
			return;
		}
		const { analysis, research, analysedAt } = reply.data;
		const record: ApplicationRecord = {
			id: crypto.randomUUID(),
			createdAt: analysedAt,
			status: 'considering',
			...(link && { url: link }),
			postingText: posting,
			analysis,
			...(research && { research })
		};
		try {
			await saveRecord(record);
		} catch {
			unsaved = record;
			problem = 'storage';
			return;
		}
		// The analysis is safe by now. A draft that stays behind is only a leftover.
		await saveDraft({ url: '', text: '', running: false }).catch(() => undefined);
		await goto(resolve('/records/[id]', { id: record.id }));
		notify(m.analyse_done());
	}

	onDestroy(() => {
		const runs = [controller, fetchRun];
		controller = fetchRun = undefined;
		for (const run of runs) run?.abort();
	});
</script>

<svelte:head><title>{m.nav_analyse()} · {m.app_name()}</title></svelte:head>

<div class="panes halves">
	<form class="pane stack" onsubmit={submit}>
		<div class="group">
			<h1 tabindex="-1">{m.analyse_title()}</h1>
			<p class="lead">{m.analyse_intro()}</p>
		</div>
		{#if !data.profile}
			<p class="notice careful">
				{m.analyse_no_profile()}
				<a href={resolve('/profile/[[section=profileSection]]', { section: 'text' })}>
					{m.analyse_no_profile_link()}
				</a>
			</p>
		{/if}
		<div class="field">
			<label for="url">{m.analyse_url()}</label>
			<div class="link">
				<input
					id="url"
					type="url"
					maxlength="4000"
					bind:value={url}
					oninput={() => keepDraft()}
					onchange={lookForEarlier}
				/>
				<button type="button" onclick={fetchPosting} disabled={!url || fetching || !!controller}>
					{fetching ? m.analyse_fetching() : m.analyse_fetch()}
				</button>
				{#if fetchRun}
					<button type="button" onclick={() => fetchRun?.abort()}>{m.cancel()}</button>
				{/if}
			</div>
		</div>
		{#if fetchProblem}<Problem code={fetchProblem} />{/if}
		{#if earlier}
			<p class="notice careful">
				{m.analyse_earlier({ date: formatDate(analysedOn(earlier)) })}
				<a href={resolve('/records/[id]', { id: earlier.id })}>{m.analyse_earlier_link()}</a>
			</p>
		{/if}
		<div class="field">
			<label for="text">{m.analyse_text()}</label>
			<textarea
				id="text"
				rows="14"
				maxlength={POSTING_MAX}
				bind:value={text}
				oninput={() => keepDraft()}
				readonly={!!controller}
				aria-describedby="text-hint"></textarea>
			<p class="hint" id="text-hint">{m.analyse_text_hint()}</p>
		</div>
		<div>
			<label class="check">
				<input
					type="checkbox"
					bind:checked={lookUpCompany}
					onchange={keepLookUp}
					disabled={!!controller}
					aria-describedby="look-up-hint"
				/>
				{m.analyse_look_up()}
			</label>
			<p class="hint" id="look-up-hint">{m.analyse_look_up_hint()}</p>
		</div>
		<div class="row">
			<button
				class="primary"
				disabled={!!missing || fetching || !!controller}
				aria-describedby={missing && 'run-hint'}
			>
				{interrupted ? m.run_again() : m.analyse_run()}
			</button>
			{#if controller}
				<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
			{/if}
			{#if missing}<p class="hint" id="run-hint">{missing}</p>{/if}
		</div>
		{#if problem}
			<Problem code={problem}>
				{#if problem !== 'storage'}
					<button type="button" onclick={() => submit()}>{m.run_again()}</button>
				{/if}
			</Problem>
		{/if}
	</form>

	<div class="pane tinted stack">
		{#if unsaved}
			<p class="notice bad">{m.analyse_unsaved()}</p>
			<div class="group">
				<h2>{unsaved.analysis.company.name}</h2>
				<p class="lead">{unsaved.analysis.role.title}</p>
			</div>
			<AnalysisSheet record={unsaved} />
		{:else if controller || interrupted}
			<article class="stack" aria-labelledby="run-title" aria-busy={!!controller}>
				<h2 id="run-title">{controller ? phase : m.analyse_interrupted()}</h2>
				{#if controller}<div class="progress"></div>{/if}
				<p>{controller ? m.analyse_running_hint() : m.analyse_interrupted_hint()}</p>
			</article>
		{:else}
			<h2>{m.gets_title()}</h2>
			<ul>
				{#each parts as { title, text: explanation } (title)}
					<li>
						<strong>{title()}</strong>
						<p class="hint">{explanation()}</p>
					</li>
				{/each}
			</ul>
			{#if data.profile && data.settings}
				<div class="group">
					<h3>{m.uses_title()}</h3>
					<p>
						{m.uses_text({
							date: formatDate(data.profile.updatedAt),
							model: modelNames[data.settings.model](),
							effort: effortNames[data.settings.effort]()
						})}
					</p>
					<p class="row">
						<a href={resolve('/profile/[[section=profileSection]]', { section: 'text' })}>
							{m.uses_profile()}
						</a>
						<a href={resolve('/settings')}>{m.uses_model()}</a>
					</p>
				</div>
			{/if}
		{/if}
	</div>
</div>

<style>
	.link {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.link input {
		flex: 1 1 14rem;
		width: auto;
		min-width: 0;
	}
	ul {
		list-style: none;
		border-bottom: 1px solid var(--border);
	}
	li {
		padding: var(--space-3) 0;
		border-top: 1px solid var(--border);
	}
	strong {
		font: 600 1.1875rem / 1.3 var(--font-display);
	}
</style>
