<script lang="ts">
	import { onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import { post } from '../api';
	import type { ErrorCode } from '../errors';
	import { m } from '#lib/paraglide/messages.js';
	import { extractText } from '../pdf/extract-text';
	import {
		builtProfileSchema,
		PROFILE_MAX,
		SOURCE_MAX,
		type Profile,
		type Settings
	} from '../schemas';
	import { saveProfile } from '../storage/db';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	type Props = {
		open: boolean;
		title: string;
		hint: string;
		settings?: Settings;
		/** The profile as it was last saved. */
		profile?: Profile;
		markdown: string;
	};
	let {
		open,
		title,
		hint,
		settings,
		profile = $bindable(),
		markdown = $bindable()
	}: Props = $props();

	/** Without a profile the CV comes first, and it stays there once the profile is built. */
	const first = !profile;
	let sourceText = $state('');
	let reading = $state(false);
	let controller = $state<AbortController>();
	let sourceProblem = $state<ErrorCode>();
	let saveProblem = $state<ErrorCode>();
	const unsaved = $derived(markdown !== (profile?.markdown ?? ''));

	async function readPdf(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		if (!file) return;
		reading = true;
		sourceProblem = undefined;
		const { getDocument } = await import('../pdf/pdfjs');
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
			const next = { markdown: markdown.trim(), updatedAt: new Date().toISOString() };
			await saveProfile(next);
			markdown = next.markdown;
			profile = next;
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
		const result = await post('profile', { settings, sourceText }, builtProfileSchema, run.signal);
		if (controller !== run) return;
		controller = undefined;
		if (!result.ok) {
			sourceProblem = result.code;
			return;
		}
		const replacing = !!profile;
		markdown = result.data.markdown;
		// A first profile is saved at once; replacing an existing one waits for the user.
		if (replacing) notify(m.profile_built());
		else if (await save()) notify(m.profile_built_saved());
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (await save()) notify(m.profile_saved());
	}

	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

{#snippet source()}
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
			<textarea id="source" rows="10" maxlength={SOURCE_MAX} bind:value={sourceText}></textarea>
		</div>
		{#if sourceProblem}<Problem code={sourceProblem} />{/if}
		<div class="row">
			<button
				type="button"
				class={{ primary: !profile }}
				disabled={!sourceText.trim() || !!controller}
				aria-describedby={sourceText.trim() ? undefined : 'build-hint'}
				onclick={build}
			>
				{controller ? m.profile_building() : m.profile_build()}
			</button>
			{#if controller}
				<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
			{/if}
			{#if !sourceText.trim()}<p class="hint" id="build-hint">{m.profile_build_wait()}</p>{/if}
		</div>
	</section>
{/snippet}

{#snippet text()}
	<form class="stack" onsubmit={submit}>
		<div class="field">
			<label for="profile">{m.profile_text()}</label>
			<textarea id="profile" rows="26" maxlength={PROFILE_MAX} bind:value={markdown}></textarea>
		</div>
		{#if saveProblem}<Problem code={saveProblem} />{/if}
		<div class="row save">
			<button class={{ primary: !!profile }} disabled={!markdown.trim() || !unsaved}>
				{m.profile_save()}
			</button>
			{#if unsaved}<span class="hint">{m.profile_unsaved()}</span>{/if}
			{#if first && profile && !unsaved}
				<a href={resolve('/profile/[[section=profileSection]]', { section: 'person' })}>
					{m.profile_next()}
				</a>
			{/if}
		</div>
	</form>
{/snippet}

<section class="pane stack" hidden={!open} aria-label={title}>
	<div class="group">
		{#if open}<h1 tabindex="-1">{title}</h1>{/if}
		<p class="lead">{hint}</p>
	</div>
	{#if first}{@render source()}{:else}{@render text()}{/if}
</section>
<div class="pane details stack" hidden={!open}>
	{#if first}{@render text()}{:else}{@render source()}{/if}
</div>

<style>
	.save {
		position: sticky;
		bottom: 0;
		padding: var(--space-3) 0;
		background: var(--canvas);
	}
</style>
