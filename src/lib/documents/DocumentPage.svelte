<script lang="ts">
	import type { DocumentPageData } from '../schemas';
	import PlainPage from './PlainPage.svelte';
	import StyledPage from './StyledPage.svelte';

	/** `level` is the heading level of the name: 1 in the PDF, 2 inside the app. */
	let { page, level = 2 }: { page: DocumentPageData; level?: 1 | 2 } = $props();
	const Template = $derived(page.template === 'styled' ? StyledPage : PlainPage);
</script>

<Template {page} {level} />
