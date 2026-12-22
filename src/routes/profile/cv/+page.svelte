<script lang="ts">
	import { onDestroy } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { post } from '#lib/api.ts';
	import { withoutBlanks } from '#lib/documents/edit.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { cvFactsReply, type CvFacts } from '#lib/schemas.ts';
	import { saveCvDetails } from '#lib/storage/db.ts';
	import CvFields from '#lib/ui/CvFields.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import PhotoField from '#lib/ui/PhotoField.svelte';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let facts = $state<CvFacts | undefined>(data.details?.facts);
	// svelte-ignore state_referenced_locally
	let savedAt = $state(data.details?.updatedAt ?? '');
	// svelte-ignore state_referenced_locally
	let saved = $state(JSON.stringify(data.details?.facts));
	let controller = $state<AbortController>();
	let problem = $state<ErrorCode>();
	const unsaved = $derived(facts !== undefined && JSON.stringify(facts) !== saved);
	const outdated = $derived(!!savedAt && !!data.profile && data.profile.updatedAt > savedAt);

	async function fill() {
		const run = (controller = new AbortController());
		problem = undefined;
		notify(m.cv_filling());
		const reply = await post(
			'cvDetails',
			{ settings: data.settings, profile: data.profile?.markdown },
			cvFactsReply,
			run.signal
		);
		if (controller !== run) return;
		controller = undefined;
		if (!reply.ok) {
			problem = reply.code;
			return;
		}
		// Nothing is saved yet, so details that were edited by hand can still be kept.
		const jobs = reply.data.jobs.map((job) => ({ ...job, id: crypto.randomUUID().slice(0, 8) }));
		facts = { ...reply.data, jobs };
		notify(m.cv_filled());
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!facts) return;
		problem = undefined;
		try {
			const tidy = withoutBlanks($state.snapshot(facts));
			const updatedAt = new Date().toISOString();
			await saveCvDetails({ facts: tidy, updatedAt });
			facts = tidy;
			saved = JSON.stringify(tidy);
			savedAt = updatedAt;
			notify(m.cv_saved());
		} catch {
			problem = 'storage';
		}
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (unsaved && (willUnload || !confirm(m.cv_leave()))) cancel();
	});
	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

<svelte:head><title>{m.cv_title()} · apply</title></svelte:head>

<div class="stack details">
	<h1 tabindex="-1">{m.cv_title()}</h1>
	<p>{m.cv_intro()}</p>
	{#if !data.profile}
		<p>
			{m.cv_no_profile()}
			<a href={resolve('/profile')}>{m.analyse_no_profile_link()}</a>
		</p>
	{:else}
		{#if outdated}<p class="outdated">{m.cv_outdated()}</p>{/if}
		<div class="row">
			<button type="button" class={{ primary: !facts }} disabled={!!controller} onclick={fill}>
				{controller ? m.cv_filling() : facts ? m.cv_fill_again() : m.cv_fill()}
			</button>
			{#if controller}
				<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
			{/if}
		</div>
	{/if}
	{#if problem}<Problem code={problem} />{/if}

	<section class="stack">
		<h2>{m.photo_title()}</h2>
		<PhotoField photo={data.photo} />
	</section>

	{#if facts}
		<form class="stack" onsubmit={save}>
			<CvFields bind:cv={facts} />
			<div class="row save">
				<button class="primary" disabled={!unsaved}>{m.cv_save()}</button>
				{#if unsaved}<span class="hint">{m.cv_unsaved()}</span>{/if}
			</div>
		</form>
	{/if}
</div>

<style>
	.details {
		max-width: 52rem;
	}
	.outdated {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--warning);
	}
	.save {
		position: sticky;
		bottom: 0;
		padding: var(--space-3) 0;
		background: var(--canvas);
	}
</style>
