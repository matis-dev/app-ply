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

	let step = $state(0);
	let connected = $state(false);
	let problem = $state<ErrorCode>();
	// svelte-ignore state_referenced_locally
	let settings = $state<Settings | undefined>(data.settings);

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
			const next = (await getProfile()) ? resolve('/') : resolve('/profile');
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

<svelte:head><title>{m.setup_title()} · apply</title></svelte:head>

<form class="stack narrow" onsubmit={next}>
	<h1 tabindex="-1">{m.setup_title()}</h1>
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
		<button class="primary" disabled={step === 0 && !connected}>
			{step === 1 ? m.setup_finish() : m.next()}
		</button>
	</div>
</form>
