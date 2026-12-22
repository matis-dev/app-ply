<script lang="ts">
	import { resolve } from '$app/paths';
	import { withoutBlanks } from '../documents/edit';
	import { m } from '#lib/paraglide/messages.js';
	import type { CvFacts, DocumentPageData } from '../schemas';
	import type { Section } from '../sections';
	import PagePreview from './PagePreview.svelte';

	let { facts, photo, section }: { facts: CvFacts; photo?: string; section: Section } = $props();

	/** The blocks that StyledPage names with `data-part`, and where each one is edited. */
	const parts = {
		photo: { section: 'person', label: m.map_photo },
		name: { section: 'person', label: m.map_name },
		about: { section: 'person', label: m.map_about },
		jobs: { section: 'jobs', label: m.map_jobs },
		education: { section: 'education', label: m.map_education },
		skills: { section: 'skills', label: m.map_skills },
		languages: { section: 'skills', label: m.map_languages },
		contact: { section: 'contact', label: m.map_contact }
	} as const satisfies Record<string, { section: Section; label: () => string }>;
	type Part = keyof typeof parts;
	type Box = { left: number; top: number; right: number; bottom: number };

	/** Room around each block, so that small ones are easy to hit when the page is small. */
	const MARGIN = 8;
	let overlay = $state<HTMLElement>();
	let boxes = $state.raw<[Part, Box][]>([]);
	let linesTooMany = $state(0);

	const page = $derived.by((): DocumentPageData => {
		const { languages, ...rest } = $state.snapshot(facts);
		const content = withoutBlanks({ ...rest, languages: languages.en });
		return { type: 'cv', language: 'en', template: 'styled', content, ...(photo && { photo }) };
	});

	/** Offsets ignore the scale of the preview, so the boxes fit at every width. */
	function boxOf(block: HTMLElement, sheet: HTMLElement): Box {
		let left = 0;
		let top = 0;
		for (
			let node: HTMLElement | null = block;
			node && node !== sheet;
			node = node.offsetParent as HTMLElement | null
		) {
			left += node.offsetLeft;
			top += node.offsetTop;
		}
		return { left, top, right: left + block.offsetWidth, bottom: top + block.offsetHeight };
	}

	function measure() {
		const sheet = overlay?.parentElement?.querySelector<HTMLElement>('article');
		if (!sheet) return;
		const blocks = [...sheet.querySelectorAll<HTMLElement>('[data-part]')];
		boxes = (Object.keys(parts) as Part[]).flatMap((part): [Part, Box][] => {
			const all = blocks.filter((block) => block.dataset.part === part);
			// Several blocks, such as the groups of skills, are one part.
			const each = all.map((block) => boxOf(block, sheet));
			const top = Math.min(...each.map((box) => box.top)) - MARGIN;
			if (!each.length || top >= sheet.offsetHeight) return [];
			const box = {
				left: Math.max(0, Math.min(...each.map(({ left }) => left)) - MARGIN),
				top: Math.max(0, top),
				right: Math.min(sheet.offsetWidth, Math.max(...each.map(({ right }) => right)) + MARGIN),
				bottom: Math.min(sheet.offsetHeight, Math.max(...each.map(({ bottom }) => bottom)) + MARGIN)
			};
			return [[part, box]];
		});
	}

	/** The preview reports after every change, and again once the fonts are loaded. */
	function measured(lines: number) {
		linesTooMany = lines;
		measure();
	}
</script>

<div class="group">
	<p>{m.map_hint()}</p>
	{#if linesTooMany}<p class="hint">{m.map_long()}</p>{/if}
</div>
<PagePreview {page} onfit={measured}>
	<nav aria-label={m.map_label()} bind:this={overlay}>
		{#each boxes as [part, { left, top, right, bottom }] (part)}
			<a
				href={resolve('/profile/[[section=profileSection]]', { section: parts[part].section })}
				aria-current={parts[part].section === section ? 'page' : undefined}
				aria-label={parts[part].label()}
				title={parts[part].label()}
				style:left="{left}px"
				style:top="{top}px"
				style:width="{right - left}px"
				style:height="{bottom - top}px"
			></a>
		{/each}
	</nav>
</PagePreview>

<style>
	/* The paper is white in both themes, so the marks use the cover, which is dark in both. */
	a {
		position: absolute;
		border-radius: var(--radius);
		outline: calc(1px / var(--scale)) dashed transparent;
	}
	a:hover {
		background: color-mix(in oklch, var(--cover-raised) 12%, transparent);
		outline: calc(2px / var(--scale)) solid var(--cover-raised);
	}
	a[aria-current] {
		background: color-mix(in oklch, var(--cover-raised) 7%, transparent);
		outline: calc(1px / var(--scale)) dashed var(--cover-raised);
	}
	a:focus-visible {
		outline: calc(3px / var(--scale)) solid var(--cover-raised);
	}
</style>
