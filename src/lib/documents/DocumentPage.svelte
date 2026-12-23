<script lang="ts">
	import type { Component } from 'svelte';
	import type { DocumentPageData } from '../schemas';
	import type { TemplateId } from '../templates';
	import BriefPage from './BriefPage.svelte';
	import EditorialPage from './EditorialPage.svelte';
	import PlainPage from './PlainPage.svelte';
	import StyledPage from './StyledPage.svelte';
	import SwissPage from './SwissPage.svelte';

	const pages: Record<TemplateId, Component<{ page: DocumentPageData; level: 1 | 2 }>> = {
		styled: StyledPage,
		editorial: EditorialPage,
		swiss: SwissPage,
		brief: BriefPage,
		plain: PlainPage
	};

	/** `level` is the heading level of the name: 1 in the PDF, 2 inside the app. */
	let { page, level = 2 }: { page: DocumentPageData; level?: 1 | 2 } = $props();
	const Template = $derived(pages[page.template]);
</script>

<Template {page} {level} />
