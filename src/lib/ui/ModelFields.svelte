<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { providers } from '../providers';
	import type { Settings } from '../schemas';

	let { settings = $bindable() }: { settings: Settings } = $props();
	const provider = $derived(providers[settings.provider]);
	const models = {
		haiku: m.model_haiku,
		sonnet: m.model_sonnet,
		opus: m.model_opus,
		'gemini-helium': m.model_helium,
		'gemini-4-neon': m.model_neon
	};
	const efforts = {
		low: m.effort_low,
		medium: m.effort_medium,
		high: m.effort_high,
		xhigh: m.effort_xhigh,
		max: m.effort_max
	};
</script>

<div class="field">
	<label for="model">{m.settings_model()}</label>
	<select id="model" bind:value={settings.model}>
		{#each provider.models as model (model)}<option value={model}>{models[model]()}</option>{/each}
	</select>
</div>
<div class="field">
	<label for="effort">{m.settings_effort()}</label>
	<select id="effort" bind:value={settings.effort} aria-describedby="effort-hint">
		{#each provider.efforts as effort (effort)}
			<option value={effort}>{efforts[effort]()}</option>
		{/each}
	</select>
	<p class="hint" id="effort-hint">{m.settings_effort_hint()}</p>
</div>
