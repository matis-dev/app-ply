<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { providerIds, providers } from '../providers';
	import { defaultSettings, type Settings } from '../schemas';

	/** Another provider has other models, so a change replaces the model and the effort too. */
	let { settings = $bindable() }: { settings?: Settings } = $props();
</script>

<fieldset class="field" aria-describedby="provider-hint">
	<legend>{m.setup_provider_legend()}</legend>
	{#each providerIds as id (id)}
		<label class="choice">
			<input
				type="radio"
				name="provider"
				value={id}
				checked={settings?.provider === id}
				onchange={() => (settings = defaultSettings(id))}
			/>
			{providers[id].name}
		</label>
	{/each}
</fieldset>
<p class="hint" id="provider-hint">{m.setup_provider_hint()}</p>

<style>
	.choice {
		display: flex;
		gap: var(--space-3);
		align-items: center;
		padding: var(--space-3) var(--space-4);
		background: var(--canvas);
		border: 1px solid var(--border-control);
		border-radius: var(--radius);
		font-weight: 400;
		cursor: pointer;
	}
	.choice:has(:checked) {
		border-color: var(--action);
		font-weight: 600;
	}
	.choice input {
		width: 1.5rem;
		height: 1.5rem;
		margin: 0;
	}
</style>
