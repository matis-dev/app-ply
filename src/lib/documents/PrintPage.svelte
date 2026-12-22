<script lang="ts">
	import type { DocumentPageData } from '../schemas';
	import DocumentPage from './DocumentPage.svelte';
	import { labels } from './labels';

	let { page }: { page: DocumentPageData } = $props();
</script>

<svelte:head><title>{labels[page.language][page.type]} - {page.content.name}</title></svelte:head>
<DocumentPage {page} level={1} />
