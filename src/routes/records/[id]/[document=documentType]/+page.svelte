<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';
	import ApplicationViews from '#lib/ui/ApplicationViews.svelte';
	import DocumentEditor from '#lib/ui/DocumentEditor.svelte';

	let { data }: PageProps = $props();
	const title = $derived.by(() => {
		if (!data.record) return m.record_missing();
		const company = data.record.analysis.company.name;
		return data.type === 'letter' ? m.doc_title_letter({ company }) : m.doc_title_cv({ company });
	});
</script>

<svelte:head><title>{title} · {m.app_name()}</title></svelte:head>

{#if data.record && data.settings && data.profile && data.details}
	<!-- Letter and CV share one editor, so a run goes on while the other one is looked at. -->
	{#key data.record.id}
		<DocumentEditor
			{title}
			type={data.type}
			record={data.record}
			settings={data.settings}
			profile={data.profile.markdown}
			facts={data.details.facts}
			photo={data.photo}
			template={data.template}
			length={data.length}
			certificates={data.certificates}
		/>
	{/key}
{:else}
	<div class="pane stack wide">
		{#if data.record}<ApplicationViews id={data.record.id} current={data.type} />{/if}
		<h1 tabindex="-1">{title}</h1>
		{#if data.record}
			<p class="lead">{m.doc_no_details()}</p>
			<div class="row">
				<a
					class="button primary"
					href={resolve('/profile/[[section=profileSection]]', { section: 'person' })}
				>
					{m.cv_link()}
				</a>
			</div>
		{:else}
			<p>{m.record_missing_text()}</p>
		{/if}
	</div>
{/if}
