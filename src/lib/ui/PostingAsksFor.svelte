<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';

	let { items, note }: { items: string[]; note?: string } = $props();
</script>

{#if items.length}
	<section class="group">
		<h2>{m.asks_title()}</h2>
		{#if note}<p class="hint">{note}</p>{/if}
		<ul>
			{#each items as item, index (index)}
				<li>{item}</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	section {
		overflow-wrap: anywhere;
	}
	ul {
		display: grid;
		gap: var(--space-1);
		padding-left: 1.2rem;
		list-style: disc;
	}
</style>
