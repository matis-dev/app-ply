<svelte:options css="injected" />

<script lang="ts">
	import type { DocumentPageData } from '../schemas';
	import DocumentPage from './DocumentPage.svelte';
	import { labels } from './labels';

	let { pages }: { pages: DocumentPageData[] } = $props();
	const first = $derived(pages[0]);
	const title = $derived(
		pages.length > 1 ? labels[first.language].application : labels[first.language][first.type]
	);
</script>

<svelte:head><title>{title} - {first.content.name}</title></svelte:head>
{#each pages as page, index (index)}
	<div class="document">
		<div class="sheet" style:--fit={page.scale}><DocumentPage {page} level={1} /></div>
	</div>
{/each}

<style>
	/* `break-before` has no effect on an inline block, so each document sits in a block of its own. */
	.document + .document {
		break-before: page;
	}
	/* The browser cuts an inline block at every page edge as it is. Any other block it would lay out
	   again for paper, which loses the margin at the top of each further page. */
	.sheet {
		display: inline-block;
		vertical-align: top;
	}
</style>
