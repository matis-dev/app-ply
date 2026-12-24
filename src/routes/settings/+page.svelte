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

<svelte:head><title>{m.nav_settings()} · {m.app_name()}</title></svelte:head>

<div class="pane stack">
	<div class="group">
		<h1 tabindex="-1">{m.nav_settings()}</h1>
		<p class="lead">{m.settings_intro()}</p>
	</div>
	<form onsubmit={save}>
		<section class="ledger">
			<div class="group">
				<h2>{m.setup_provider()}</h2>
				<p class="hint">{m.settings_provider_text()}</p>
			</div>
			<div class="stack"><ProviderField bind:settings /></div>
		</section>
		<section class="ledger">
			<div class="group">
				<h2>{m.setup_model()}</h2>
				<p class="hint">{m.settings_model_text()}</p>
			</div>
			<div class="stack">
				<ModelFields bind:settings />
				{#if problem}<Problem code={problem} />{/if}
				<div class="row"><button class="primary">{m.settings_save()}</button></div>
			</div>
		</section>
	</form>
	<section class="ledger">
		<div class="group">
			<h2>{m.setup_connection()}</h2>
			<p class="hint">
				{m.setup_connection_text({ name: providers[settings.provider].name })}
			</p>
		</div>
		<div class="stack">
			{#key settings.provider}<Connection provider={settings.provider} />{/key}
		</div>
	</section>
	<section class="ledger">
		<div class="group">
			<h2>{m.settings_storage()}</h2>
			<p class="hint">{m.storage_text()}</p>
			<p class="hint">{m.backup_text()}</p>
		</div>
		<div class="stack"><BackupSection /></div>
	</section>
</div>
