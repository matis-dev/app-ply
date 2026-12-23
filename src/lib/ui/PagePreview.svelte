<script lang="ts">
	import type { Snippet } from 'svelte';
	import DocumentPage from '../documents/DocumentPage.svelte';
	import { fitPage, MM, type Fit } from '../documents/fit';
	import { m } from '#lib/paraglide/messages.js';
	import type { DocumentPageData } from '../schemas';

	type Props = {
		page: DocumentPageData;
		onfit: (fit: Fit) => void;
		/** Drawn over the page, at its real size. */
		children?: Snippet;
	};
	let { page, onfit, children }: Props = $props();

	/** 210 mm in CSS pixels. The page keeps its real size and is only scaled to fit the column. */
	const PAGE_WIDTH = 210 * MM;
	let width = $state(0);
	let frame = $state<HTMLElement>();
	let pages = $state(1);

	function measure() {
		if (!frame) return;
		const result = fitPage(frame, page);
		pages = result.pages;
		onfit(result);
	}

	$effect(() => {
		void page; // Every change to the page can change what fits.
		void width; // What is drawn over the page has a smallest size on the screen.
		measure();
		// Until the font has loaded, a substitute with other widths is measured.
		void document.fonts.ready.then(measure);
	});
</script>

<section
	class="frame"
	aria-label={m.doc_preview()}
	style:aspect-ratio="210 / {297 * pages}"
	bind:this={frame}
	bind:clientWidth={width}
>
	<div class="sheets" style:--scale={width / PAGE_WIDTH}>
		<DocumentPage {page} />
		{#each { length: pages - 1 }, index (index)}
			<div class="cut" style:top="{297 * (index + 1)}mm"></div>
		{/each}
		{@render children?.()}
	</div>
</section>

<style>
	.frame {
		/* Its height is an aspect ratio. Worked out from the measured width, it would set off itself. */
		overflow: hidden;
		background: #fff;
		box-shadow: 0 1px 6px var(--shadow);
	}
	.sheets {
		position: relative;
		width: 210mm;
		scale: var(--scale);
		transform-origin: 0 0;
	}
	/* The gap between two sheets, drawn over their empty margins. */
	.cut {
		position: absolute;
		left: 0;
		right: 0;
		height: 4mm;
		margin-top: -2mm;
		background: var(--border);
	}
</style>
