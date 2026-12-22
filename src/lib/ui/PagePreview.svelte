<script lang="ts">
	import type { Snippet } from 'svelte';
	import DocumentPage from '../documents/DocumentPage.svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { DocumentPageData } from '../schemas';

	type Props = {
		page: DocumentPageData;
		onfit: (linesTooMany: number) => void;
		/** Drawn over the page, at its real size. */
		children?: Snippet;
	};
	let { page, onfit, children }: Props = $props();

	/** 210 mm in CSS pixels. The page keeps its real size and is only scaled to fit the column. */
	const PAGE_WIDTH = (210 / 25.4) * 96;
	let width = $state(0);
	let frame = $state<HTMLElement>();

	function measure() {
		if (!frame) return;
		const extra = [...frame.querySelectorAll<HTMLElement>('[data-fit]')].map((area) => {
			const missing = area.scrollHeight - area.clientHeight;
			return missing > 1 ? Math.ceil(missing / parseFloat(getComputedStyle(area).lineHeight)) : 0;
		});
		onfit(Math.max(0, ...extra));
	}

	$effect(() => {
		void page; // Every change to the page can change what fits.
		measure();
		// Until the font has loaded, a substitute with other widths is measured.
		void document.fonts.ready.then(measure);
	});
</script>

<section class="frame" aria-label={m.doc_preview()} bind:this={frame} bind:clientWidth={width}>
	<div style:--scale={width / PAGE_WIDTH}><DocumentPage {page} />{@render children?.()}</div>
</section>

<style>
	.frame {
		/* Not a height worked out from the measured width: the measuring would set off itself. */
		aspect-ratio: 210 / 297;
		overflow: hidden;
		background: #fff;
		box-shadow: 0 1px 6px var(--shadow);
	}
	div {
		position: relative;
		width: 210mm;
		scale: var(--scale);
		transform-origin: 0 0;
	}
</style>
