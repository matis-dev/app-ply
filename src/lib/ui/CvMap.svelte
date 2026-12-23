<script lang="ts">
	import { resolve } from '$app/paths';
	import { withoutBlanks } from '../documents/edit';
	import type { Fit } from '../documents/fit';
	import { m } from '#lib/paraglide/messages.js';
	import type { CvFacts, CvLength, DocumentPageData } from '../schemas';
	import type { Section } from '../sections';
	import type { TemplateId } from '../templates';
	import PagePreview from './PagePreview.svelte';

	type Props = {
		facts: CvFacts;
		photo?: string;
		section: Section;
		template: TemplateId;
		length: CvLength;
	};
	let { facts, photo, section, template, length }: Props = $props();

	/** The blocks that every template names with `data-part`, and where each one is edited. */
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
	/** The smallest height of a link on the screen, in pixels (WCAG 2.5.8). */
	const LEAST = 24;
	let overlay = $state<HTMLElement>();
	let boxes = $state.raw<[Part, Box][]>([]);
	let pages = $state(1);
	/** True when `one` overflows the page and the map expands so lower parts stay clickable. */
	let overflowed = $state(false);

	const content = $derived.by(() => {
		const { languages, ...rest } = $state.snapshot(facts);
		return withoutBlanks({ ...rest, languages: languages.en });
	});

	$effect(() => {
		void content;
		void photo;
		void template;
		void length;
		overflowed = false;
	});

	const effectiveLength = $derived<CvLength>(length === 'more' || overflowed ? 'more' : 'one');

	const page = $derived.by((): DocumentPageData => ({
		type: 'cv',
		language: 'en',
		length: effectiveLength,
		template,
		content,
		...(photo && { photo })
	}));

	/** Around all pieces of a block that goes on over a page, in the real size of the page. */
	function boxOf(block: HTMLElement, sheet: HTMLElement): Box {
		const page = sheet.getBoundingClientRect();
		const scale = page.width / sheet.offsetWidth;
		const { left, top, right, bottom } = block.getBoundingClientRect();
		return {
			left: (left - page.left) / scale,
			top: (top - page.top) / scale,
			right: (right - page.left) / scale,
			bottom: (bottom - page.top) / scale
		};
	}

	function measure() {
		const sheet = overlay?.parentElement?.querySelector<HTMLElement>('article');
		if (!sheet) return;
		const least = LEAST * (sheet.offsetWidth / sheet.getBoundingClientRect().width);
		const blocks = [...sheet.querySelectorAll<HTMLElement>('[data-part]')];
		boxes = (Object.keys(parts) as Part[]).flatMap((part): [Part, Box][] => {
			const all = blocks.filter((block) => block.dataset.part === part);
			// Several blocks, such as the groups of skills, are one part.
			const each = all.map((block) => boxOf(block, sheet));
			if (!each.length) return [];
			const top = Math.min(...each.map((box) => box.top)) - MARGIN;
			const bottom = Math.max(...each.map((box) => box.bottom)) + MARGIN;
			const more = Math.max(0, least - (bottom - top)) / 2;
			const box = {
				left: Math.max(0, Math.min(...each.map(({ left }) => left)) - MARGIN),
				top: Math.max(0, top - more),
				right: Math.min(sheet.offsetWidth, Math.max(...each.map(({ right }) => right)) + MARGIN),
				bottom: Math.min(sheet.offsetHeight, bottom + more)
			};
			return [[part, box]];
		});
	}

	/** The preview reports after every change, and again once the fonts are loaded. */
	function measured(fit: Fit) {
		if (length === 'one' && effectiveLength === 'one' && fit.linesTooMany > 0) {
			overflowed = true;
			return;
		}
		pages = fit.pages;
		measure();
	}
</script>

<div class="group">
	<p>{m.map_hint()}</p>
	{#if pages > 1}
		<p class="hint">{overflowed ? m.map_long_one() : m.map_long()}</p>
	{/if}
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
