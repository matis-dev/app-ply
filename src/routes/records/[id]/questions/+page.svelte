<script lang="ts">
	import type { PageProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';
	import Questions from '#lib/ui/Questions.svelte';

	let { data }: PageProps = $props();
	const title = $derived(
		data.record
			? m.questions_title({ company: data.record.analysis.company.name })
			: m.record_missing()
	);
</script>

<svelte:head><title>{title} · {m.app_name()}</title></svelte:head>

{#if data.record && data.settings}
	{#key data.record.id}
		<Questions
			{title}
			record={data.record}
			settings={data.settings}
			profile={data.profile?.markdown}
			facts={data.details?.facts}
		/>
	{/key}
{:else}
	<div class="pane stack wide">
		<h1 tabindex="-1">{title}</h1>
		<p>{m.record_missing_text()}</p>
	</div>
{/if}
