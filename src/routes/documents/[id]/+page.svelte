<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';
	import DocumentEditor from '#lib/ui/DocumentEditor.svelte';

	let { data }: PageProps = $props();
	const company = $derived(data.record?.analysis.company.name);
	const title = $derived(company ? m.doc_title({ company }) : m.record_missing());
</script>

<svelte:head><title>{title} · apply</title></svelte:head>

<div class="stack">
	<h1 tabindex="-1">{title}</h1>
	{#if data.record}
		<p><a href={resolve('/records/[id]', { id: data.record.id })}>{m.doc_back()}</a></p>
		{#if data.settings && data.profile && data.details}
			<DocumentEditor
				record={data.record}
				settings={data.settings}
				profile={data.profile.markdown}
				facts={data.details.facts}
				photo={data.photo}
			/>
		{:else}
			<p>
				{m.doc_no_details()}
				<a href={resolve('/profile/cv')}>{m.cv_link()}</a>
			</p>
		{/if}
	{/if}
</div>
