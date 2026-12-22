<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import type { PageProps } from './$types';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { providers } from '#lib/providers.ts';
	import type { Settings } from '#lib/schemas.ts';
	import { saveSettings } from '#lib/storage/db.ts';
	import BackupSection from '#lib/ui/BackupSection.svelte';
	import Connection from '#lib/ui/Connection.svelte';
	import ModelFields from '#lib/ui/ModelFields.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';
	import ProviderField from '#lib/ui/ProviderField.svelte';

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	let settings = $state<Settings>(data.settings!);
	let problem = $state<ErrorCode>();

	async function save(event: SubmitEvent) {
		event.preventDefault();
		problem = undefined;
		try {
			await saveSettings(settings);
			await invalidateAll();
			notify(m.settings_saved());
		} catch {
			problem = 'storage';
		}
	}
</script>

<svelte:head><title>{m.nav_settings()} · apply</title></svelte:head>

<div class="stack narrow">
	<h1 tabindex="-1">{m.nav_settings()}</h1>
	<form class="stack" onsubmit={save}>
		<h2>{m.setup_provider()}</h2>
		<ProviderField bind:settings />
		<h2>{m.setup_model()}</h2>
		<ModelFields bind:settings />
		{#if problem}<Problem code={problem} />{/if}
		<div class="row"><button class="primary">{m.settings_save()}</button></div>
	</form>
	<section class="stack">
		<h2>{m.setup_connection()}</h2>
		<p>{m.setup_connection_text({ name: providers[settings.provider].name })}</p>
		{#key settings.provider}<Connection provider={settings.provider} />{/key}
	</section>
	<section class="stack">
		<h2>{m.settings_storage()}</h2>
		<p>{m.storage_text()}</p>
	</section>
	<BackupSection />
</div>
