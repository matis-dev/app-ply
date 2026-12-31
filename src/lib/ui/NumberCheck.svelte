<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import type { UnknownNumber } from '../documents/numbers';

	const PAUSE_MS = 500;
	/** `hint` says what the numbers were compared with. */
	let { items, hint = m.numbers_hint() }: { items: UnknownNumber[]; hint?: string } = $props();
	const id = $props.id();

	// Show the initial list at once; follow edits after a short pause in typing.
	// svelte-ignore state_referenced_locally
	let shown = $state(items);
	let ready = false;

	$effect(() => {
		const next = items;
		if (!ready) {
			ready = true;
			return;
		}
		const timer = setTimeout(() => (shown = next), PAUSE_MS);
		return () => clearTimeout(timer);
	});
</script>

{#if shown.length}
	<section class="notice careful group" aria-labelledby={id}>
		<h2 {id}>{m.numbers_title()}</h2>
		<p>{hint}</p>
		<ul>
			{#each shown as item, index (index)}
				<li>
					{item.before}<strong>{item.number}</strong>{item.after}
					{#if item.inPosting}
						— {m.numbers_posting()}
					{/if}
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	section {
		overflow-wrap: anywhere;
	}
	h2 {
		font-size: var(--step-2);
	}
	p,
	ul {
		color: var(--text);
	}
	ul {
		display: grid;
		gap: var(--space-1);
		padding-left: 1.2rem;
		list-style: disc;
	}
</style>
