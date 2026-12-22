<script lang="ts">
	import type { Snippet } from 'svelte';
	import { errorMessages, type ErrorCode } from '../errors';

	let { code, children }: { code: ErrorCode; children?: Snippet } = $props();
</script>

<!-- Taking focus is the announcement, so this is not also a live region. -->
<div class="problem" tabindex="-1" {@attach (node: HTMLElement) => node.focus()}>
	<p>{errorMessages[code]()}</p>
	{#if children}<div class="row">{@render children()}</div>{/if}
</div>

<style>
	.problem {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--surface);
		border: 1px solid var(--danger);
	}
	p {
		color: var(--danger);
		font-weight: 600;
	}
</style>
