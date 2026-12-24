<script lang="ts">
	import { untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { providers } from '#lib/providers.ts';
	import type { Settings } from '#lib/schemas.ts';
	import { getProfile, saveSettings } from '#lib/storage/db.ts';
	import Connection from '#lib/ui/Connection.svelte';
	import ModelFields from '#lib/ui/ModelFields.svelte';
	import Problem from '#lib/ui/Problem.svelte';
	import ProviderField from '#lib/ui/ProviderField.svelte';

	let { data }: PageProps = $props();
	const titles = [m.setup_provider, m.setup_model];
	const later = [
		{ title: m.setup_then_profile, text: m.setup_then_profile_text },
		{ title: m.setup_then_analyse, text: m.setup_then_analyse_text },
		{ title: m.setup_then_send, text: m.setup_then_send_text }
	];

	let step = $state(0);
	let connected = $state(false);
	let problem = $state<ErrorCode>();
	// svelte-ignore state_referenced_locally
	let settings = $state<Settings | undefined>(data.settings);

	const missing = $derived.by(() => {
		if (step > 0 || connected) return undefined;
		return settings ? m.setup_wait_connection() : m.setup_wait_provider();
	});

	/** The connection was checked for the provider chosen before. */
	function choose(chosen: Settings | undefined) {
		settings = chosen;
		connected = false;
	}

	async function finish() {
		if (!settings) return;
		problem = undefined;
		try {
			await saveSettings(settings);
			const next = (await getProfile())
				? resolve('/jobs/[[job]]', {})
				: resolve('/profile/[[section=profileSection]]', { section: 'text' });
			await goto(next, { invalidateAll: true });
		} catch {
			problem = 'storage';
		}
	}

	function next(event: SubmitEvent) {
		event.preventDefault();
		if (step === 1) void finish();
		else if (connected) step += 1;
	}
</script>

<svelte:head><title>{m.setup_title()} · {m.app_name()}</title></svelte:head>

<div class="panes halves">
	<form class="pane stack" onsubmit={next}>
		<div class="group">
			<h1 tabindex="-1">{m.setup_title()}</h1>
			<p class="lead">{m.setup_intro()}</p>
		</div>
		{#key step}
			<h2
				tabindex="-1"
				{@attach (node: HTMLElement) => {
					if (untrack(() => step > 0 || connected)) node.focus();
				}}
			>
				{m.setup_step({ step: step + 1, total: titles.length, title: titles[step]() })}
			</h2>
		{/key}

		{#if step === 0}
			<ProviderField bind:settings={() => settings, choose} />
			<section class={['stack', { 'visually-hidden': !settings }]}>
				<p aria-live="polite">
					{#if settings}{m.setup_connection_text({ name: providers[settings.provider].name })}{/if}
				</p>
				{#if settings}
					{#key settings.provider}
						<Connection provider={settings.provider} bind:connected />
					{/key}
				{/if}
			</section>
		{:else if settings}
			<ModelFields bind:settings />
		{/if}

		{#if problem}<Problem code={problem} />{/if}
		<div class="row">
			{#if step > 0}<button type="button" onclick={() => (step -= 1)}>{m.back()}</button>{/if}
			<button class="primary" disabled={!!missing} aria-describedby={missing && 'next-hint'}>
				{step === 1 ? m.setup_finish() : m.next()}
			</button>
			{#if missing}<p class="hint" id="next-hint">{missing}</p>{/if}
		</div>
	</form>
	<aside class="pane tinted stack">
		<h2>{m.setup_then()}</h2>
		<ol>
			{#each later as { title, text } (title)}
				<li>
					<strong>{title()}</strong>
					<p class="hint">{text()}</p>
				</li>
			{/each}
		</ol>
	</aside>
</div>

<style>
	ol {
		display: grid;
		gap: var(--space-4);
		padding-left: 1.4rem;
	}
	strong,
	li::marker {
		font: 600 1.1875rem / 1.3 var(--font-display);
	}
</style>
