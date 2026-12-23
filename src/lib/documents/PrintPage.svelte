<svelte:options css="injected" />

<script lang="ts">
	import type { DocumentPageData } from '../schemas';
	import DocumentPage from './DocumentPage.svelte';
	import { labels } from './labels';

	let { page }: { page: DocumentPageData } = $props();
</script>

<svelte:head><title>{labels[page.language][page.type]} - {page.content.name}</title></svelte:head>
<div class="sheet" style:--fit={page.scale}><DocumentPage {page} level={1} /></div>

<style>
	/* The browser cuts an inline block at every page edge as it is. Any other block it would lay out
	   again for paper, which loses the margin at the top of each further page. */
	.sheet {
		display: inline-block;
		vertical-align: top;
	}
</style>
