<script lang="ts">
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { m } from '#lib/paraglide/messages.js';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{m.nav_records()} · apply</title></svelte:head>

{#if data.records.length}
	<p class="hint">{m.records_choose()}</p>
{:else}
	<p>{m.records_empty()} <a href={resolve('/')}>{m.records_empty_link()}</a></p>
{/if}
