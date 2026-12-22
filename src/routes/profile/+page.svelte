<script lang="ts">
	import { beforeNavigate } from '$app/navigation';
	import { onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { post } from '#lib/api.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { extractText } from '#lib/pdf/extract-text.ts';
	import { builtProfileSchema, PROFILE_MAX, SOURCE_MAX } from '#lib/schemas.ts';
	import { saveProfile } from '#lib/storage/db.ts';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let saved = $state(data.profile?.markdown ?? '');
	// svelte-ignore state_referenced_locally
	let markdown = $state(saved);
	let sourceText = $state('');
	let reading = $state(false);
	let controller = $state<AbortController>();
	let sourceProblem = $state<ErrorCode>();
	let saveProblem = $state<ErrorCode>();
	const unsaved = $derived(markdown !== saved);

	async function readPdf(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		if (!file) return;
		reading = true;
		sourceProblem = undefined;
		const { getDocument } = await import('#lib/pdf/pdfjs.ts');
		const result = await extractText(file, getDocument);
		reading = false;
		if (result.ok) {
			sourceText = result.data;
			notify(m.profile_read());
		} else sourceProblem = result.code;
	}

	async function save() {
		saveProblem = undefined;
		try {
			await saveProfile({ markdown, updatedAt: new Date().toISOString() });
			markdown = markdown.trim();
			saved = markdown;
			return true;
		} catch {
			saveProblem = 'storage';
			return false;
		}
	}

	async function build() {
		const run = (controller = new AbortController());
		sourceProblem = undefined;
		notify(m.profile_building());
		const result = await post(
			'profile',
			{ settings: data.settings, sourceText },
			builtProfileSchema,
			run.signal
		);
		if (controller !== run) return;
		controller = undefined;
		if (!result.ok) {
			sourceProblem = result.code;
			return;
		}
		const replacing = saved !== '';
		markdown = result.data.markdown;
		// A first profile is saved at once; replacing an existing one waits for the user.
		if (replacing) notify(m.profile_built());
		else if (await save()) notify(m.profile_built_saved());
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (await save()) notify(m.profile_saved());
	}

	beforeNavigate(({ cancel, willUnload }) => {
		if (unsaved && (willUnload || !confirm(m.profile_leave()))) cancel();
	});
	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

<svelte:head><title>{m.nav_profile()} · apply</title></svelte:head>

<div class="stack">
	<h1 tabindex="-1">{m.nav_profile()}</h1>
	<div class="panes">
		<section class="stack">
			<h2>{m.profile_source()}</h2>
			<div class="field">
				<label for="cv">{m.profile_file()}</label>
				<input
					id="cv"
					type="file"
					accept="application/pdf"
					onchange={readPdf}
					aria-describedby="cv-hint"
				/>
				<p class="hint" id="cv-hint">{m.profile_file_hint()}</p>
			</div>
			{#if reading}<p>{m.profile_reading()}</p>{/if}
			<div class="field">
				<label for="source">{m.profile_source_text()}</label>
				<textarea id="source" rows="12" maxlength={SOURCE_MAX} bind:value={sourceText}></textarea>
			</div>
			{#if sourceProblem}<Problem code={sourceProblem} />{/if}
			<div class="row">
				<button
					type="button"
					class={{ primary: !saved }}
					disabled={!sourceText.trim() || !!controller}
					onclick={build}
				>
					{controller ? m.profile_building() : m.profile_build()}
				</button>
				{#if controller}
					<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
				{/if}
			</div>
		</section>

		<form class="stack" onsubmit={submit}>
			<h2>{m.profile_yours()}</h2>
			<div class="field">
				<label for="profile">{m.profile_text()}</label>
				<textarea
					id="profile"
					rows="26"
					maxlength={PROFILE_MAX}
					bind:value={markdown}
					aria-describedby="profile-hint"></textarea>
				<p class="hint" id="profile-hint">{m.profile_text_hint()}</p>
			</div>
			{#if saveProblem}<Problem code={saveProblem} />{/if}
			<div class="row">
				<button class={{ primary: !!saved }} disabled={!markdown.trim() || !unsaved}>
					{m.profile_save()}
				</button>
				{#if unsaved}<span class="hint">{m.profile_unsaved()}</span>{/if}
				{#if saved}<a href={resolve('/profile/cv')}>{m.cv_link()}</a>{/if}
			</div>
		</form>
	</div>
</div>
