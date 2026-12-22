<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import type { DocumentType } from '../schemas';

	/** `current` is empty for the analysis. */
	let { id, current }: { id: string; current?: DocumentType } = $props();
	const documents = [
		{ document: 'letter', label: m.view_letter },
		{ document: 'cv', label: m.view_cv }
	] as const;
</script>

<nav class="segments" aria-label={m.views_label()}>
	<a href={resolve('/records/[id]', { id })} aria-current={current ? undefined : 'page'}>
		{m.view_analysis()}
	</a>
	{#each documents as { document, label } (document)}
		<a
			href={resolve('/records/[id]/[document=documentType]', { id, document })}
			aria-current={current === document ? 'page' : undefined}
		>
			{label()}
		</a>
	{/each}
</nav>
