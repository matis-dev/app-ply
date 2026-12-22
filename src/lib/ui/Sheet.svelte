<script lang="ts">
	import type { Snippet } from 'svelte';

	type Props = {
		title: string;
		subtitle?: string;
		aside?: Snippet;
		children: Snippet;
		busy?: boolean;
	};
	let { title, subtitle, aside, children, busy = false }: Props = $props();
	const id = $props.id();
</script>

<!-- The owner's CV layout: a masthead cut on the diagonal over a narrow and a wide column. -->
<article class="sheet" aria-labelledby={id} aria-busy={busy}>
	<div class="masthead">
		<header>
			<h2 {id}>{title}</h2>
			{#if subtitle}<p>{subtitle}</p>{/if}
		</header>
	</div>
	<div class={['columns', { split: aside }]}>
		{#if aside}<div class="aside">{@render aside()}</div>{/if}
		<div class="main">{@render children()}</div>
	</div>
</article>

<style>
	.sheet {
		display: grid;
		grid-template-rows: auto 1fr;
		min-height: min(70rem, 80vh);
		background: var(--surface);
		box-shadow: 0 1px 6px var(--shadow);
		overflow-wrap: anywhere;
	}
	.masthead {
		position: relative;
		z-index: 1;
		filter: drop-shadow(0 3px 3px var(--shadow));
	}
	header {
		padding: var(--space-6) var(--space-6) 5.5rem;
		background: var(--surface);
		clip-path: polygon(0 0, 100% 0, 100% calc(100% - 3.5rem), 0 100%);
	}
	h2 {
		font-size: var(--step-4);
	}
	header p {
		font: italic 300 var(--step-2) / 1.3 var(--font-display);
	}
	.columns {
		display: grid;
		margin-top: -3.5rem;
	}
	.aside,
	.main {
		display: grid;
		gap: var(--space-5);
		align-content: start;
		padding: 5rem var(--space-6) var(--space-6);
	}
	.aside + .main {
		padding-top: var(--space-5);
	}
	@media (min-width: 48rem) {
		.split {
			grid-template-columns: 37% 1fr;
		}
		.aside {
			box-shadow: 3px 0 4px -2px var(--shadow);
		}
		.aside + .main {
			padding-top: 4.5rem;
		}
	}
</style>
