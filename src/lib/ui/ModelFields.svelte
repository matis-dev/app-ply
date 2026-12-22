<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { providers } from '../providers';
	import type { Settings } from '../schemas';
	import { effortNames, modelNames } from './model-names';

	let { settings = $bindable() }: { settings: Settings } = $props();
	const provider = $derived(providers[settings.provider]);
</script>

<div class="field">
	<label for="model">{m.settings_model()}</label>
	<select id="model" bind:value={settings.model}>
		{#each provider.models as model (model)}<option value={model}>
				{modelNames[model]()}
			</option>{/each}
	</select>
</div>
<div class="field">
	<label for="effort">{m.settings_effort()}</label>
	<select id="effort" bind:value={settings.effort} aria-describedby="effort-hint">
		{#each provider.efforts as effort (effort)}
			<option value={effort}>{effortNames[effort]()}</option>
		{/each}
	</select>
	<p class="hint" id="effort-hint">{m.settings_effort_hint()}</p>
</div>
