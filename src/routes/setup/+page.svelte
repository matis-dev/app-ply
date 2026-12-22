<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { providers, type ProviderId } from '#lib/providers.ts';
	import type { Settings } from '#lib/schemas.ts';
	import { getProfile, requestPersistence, saveSettings } from '#lib/storage/db.ts';
	import Connection from '#lib/ui/Connection.svelte';
	import ModelFields from '#lib/ui/ModelFields.svelte';
	import Problem from '#lib/ui/Problem.svelte';

	let { data }: PageProps = $props();
	const providerIds = Object.keys(providers) as ProviderId[];
	const titles = [m.setup_provider, m.setup_connection, m.setup_model];

	let step = $state(0);
	let connected = $state(false);
	let problem = $state<ErrorCode>();
	let settings = $state<Settings>(
		// svelte-ignore state_referenced_locally
		data.settings ?? {
			provider: 'claude',
			model: providers.claude.defaultModel,
			effort: providers.claude.defaultEffort
		}
	);

	async function finish() {
		problem = undefined;
		try {
			await saveSettings(settings);
			await requestPersistence();
			const next = (await getProfile()) ? resolve('/') : resolve('/profile');
			await goto(next, { invalidateAll: true });
		} catch {
			problem = 'storage';
		}
	}

	function next(event: SubmitEvent) {
		event.preventDefault();
		if (step === 2) void finish();
		else step += 1;
	}
</script>

<svelte:head><title>{m.setup_title()} · apply</title></svelte:head>

<form class="stack narrow" onsubmit={next}>
	<h1 tabindex="-1">{m.setup_title()}</h1>
	{#key step}
		<h2
			tabindex="-1"
			{@attach (node: HTMLElement) => (step > 0 || connected ? node.focus() : undefined)}
		>
			{m.setup_step({ step: step + 1, total: titles.length, title: titles[step]() })}
		</h2>
	{/key}

	{#if step === 0}
		<fieldset class="field" aria-describedby="provider-hint">
			<legend>{m.setup_provider_legend()}</legend>
			{#each providerIds as id (id)}
				<label class="choice">
					<input type="radio" name="provider" value={id} bind:group={settings.provider} />
					{providers[id].name}
				</label>
			{/each}
		</fieldset>
		<p class="hint" id="provider-hint">{m.setup_provider_hint()}</p>
	{:else if step === 1}
		<p>{m.setup_connection_text({ name: providers[settings.provider].name })}</p>
		<Connection provider={settings.provider} bind:connected />
	{:else}
		<ModelFields bind:settings />
	{/if}

	{#if problem}<Problem code={problem} />{/if}
	<div class="row">
		{#if step > 0}<button type="button" onclick={() => (step -= 1)}>{m.back()}</button>{/if}
		<button class="primary" disabled={step === 1 && !connected}>
			{step === 2 ? m.setup_finish() : m.next()}
		</button>
	</div>
</form>

<style>
	.choice {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		padding: var(--space-3) var(--space-4);
		background: var(--surface);
		border: 1px solid var(--border-control);
		cursor: pointer;
	}
	.choice input {
		width: 1.5rem;
		height: 1.5rem;
		margin: 0;
	}
</style>
