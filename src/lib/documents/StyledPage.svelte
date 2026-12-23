<svelte:options css="injected" />

<script lang="ts">
	import type { DocumentPageData } from '../schemas';
	import Icon from './Icon.svelte';
	import { formatPeriod, labels } from './labels';

	let { page, level }: { page: DocumentPageData; level: 1 | 2 } = $props();
	const words = $derived(labels[page.language]);
	const contact = $derived(page.content.contact);
	const main = $derived(`h${level}`);
	const section = $derived(`h${level + 1}`);

	// The owner's two mastheads, in millimetres: the tall one leaves room for the photo.
	const top = $derived(page.photo ? { left: 81.4, right: 53.4 } : { left: 36.4, right: 23.9 });
	const bottom = { left: 291.4, right: 253 };
	const DIVIDER = 77.7;
	const FADE = 2.2;

	type Edge = { left: number; right: number };
	const heightAt = ({ left, right }: Edge, x: number) => left + ((right - left) * x) / 210;
	/** A shadow drawn as a gradient. A CSS shadow filter would turn the text into an image. */
	function shade(edge: Edge, fade: number) {
		const slope = (edge.right - edge.left) / 210;
		const length = Math.hypot(slope, 1);
		const middle = heightAt(edge, 105);
		return {
			points: `0,${edge.left} 210,${edge.right} 210,${edge.right + fade} 0,${edge.left + fade}`,
			x2: 105 - (slope / length) * fade,
			y1: middle,
			y2: middle + fade / length
		};
	}
	const shadows = $derived([
		shade(top, FADE),
		...(page.type === 'letter' ? [shade(bottom, -FADE)] : [])
	]);
	const dividerEnd = $derived(page.type === 'letter' ? heightAt(bottom, DIVIDER) : 297);
	const more = $derived(page.type === 'cv' && page.length === 'more');
	const id = $props.id();
</script>

{#snippet contactBlock()}
	<section data-part="contact">
		<svelte:element this={section} class="heading">{words.contact}</svelte:element>
		<ul class="contact">
			{#if contact.email}<li><Icon name="email" />{contact.email}</li>{/if}
			{#if contact.phone}<li><Icon name="phone" />{contact.phone}</li>{/if}
			{#if contact.street || contact.city}
				<li>
					<Icon name="address" />
					<span>
						{contact.street}{#if contact.street && contact.city}<br />{/if}{contact.city}
					</span>
				</li>
			{/if}
			{#if contact.linkedin}<li><Icon name="linkedin" />{contact.linkedin}</li>{/if}
			{#if contact.website}<li><Icon name="website" />{contact.website}</li>{/if}
		</ul>
	</section>
{/snippet}

<article class={['page', page.type, { photo: page.photo, more }]} lang={page.language}>
	{#if page.photo}<img src={page.photo} alt="" data-part="photo" />{/if}
	<svg class="cuts" viewBox="0 0 210 297" aria-hidden="true">
		{#each shadows as { points, x2, y1, y2 }, index (index)}
			<linearGradient id="{id}-{index}" gradientUnits="userSpaceOnUse" x1="105" {y1} {x2} {y2}>
				<stop offset="0" stop-opacity=".22" /><stop offset="1" stop-opacity="0" />
			</linearGradient>
			<polygon {points} fill="url(#{id}-{index})" />
		{/each}
		<linearGradient id="{id}-divider">
			<stop offset="0" stop-opacity=".22" /><stop offset="1" stop-opacity="0" />
		</linearGradient>
		<rect
			x={DIVIDER}
			y={heightAt(top, DIVIDER)}
			width="1.4"
			height={dividerEnd - heightAt(top, DIVIDER)}
			fill="url(#{id}-divider)"
		/>
	</svg>
	{#if more}<div class="divider"></div>{/if}

	<header data-part="name">
		<svelte:element this={main} class="name">{page.content.name}</svelte:element>
		<p>{page.content.title}</p>
	</header>

	{#if page.type === 'letter'}
		<div class="side" data-fit>{@render contactBlock()}</div>
		<div class="main" data-fit>
			<p class="greeting">{page.content.greeting}</p>
			{#each page.content.body.split(/\n\s*\n/) as paragraph, index (index)}
				<p class="paragraph">{paragraph}</p>
			{/each}
			<p class="closing">{page.content.closing}<br />{page.content.name}</p>
		</div>
	{:else}
		<div class="flow">
			<div class="columns">
				<div class="main" data-fit>
					<section data-part="about">
						<svelte:element this={section} class="heading">{words.about}</svelte:element>
						{#each page.content.summary.split(/\n+/) as paragraph, index (index)}
							<p class="about">{paragraph}</p>
						{/each}
					</section>
					<section data-part="jobs">
						<svelte:element this={section} class="heading">{words.experience}</svelte:element>
						{#each page.content.jobs as job (job.id)}
							<div class="job">
								<p class="period">{formatPeriod(job, page.language)}</p>
								<div>
									<p class="role">{job.title}</p>
									<p class="employer">{[job.employer, job.place].filter(Boolean).join(' - ')}</p>
									<ul>
										{#each job.bullets as bullet, index (index)}<li>{bullet}</li>{/each}
									</ul>
								</div>
							</div>
						{/each}
					</section>
				</div>
				<div class="side" data-fit>
					<section data-part="education">
						<svelte:element this={section} class="heading">{words.education}</svelte:element>
						{#each page.content.education as course, index (index)}
							<div class="course">
								<p class="period">{formatPeriod(course, page.language)}</p>
								<div>
									<p class="role">{course.title}</p>
									<p>{course.place}</p>
								</div>
							</div>
						{/each}
					</section>
					{#each page.content.skills as { name, items }, index (index)}
						<section data-part="skills">
							<svelte:element this={section} class="heading">{name}</svelte:element>
							<p class="skills">{items.join(', ')}</p>
						</section>
					{/each}
					<section data-part="languages">
						<svelte:element this={section} class="heading">{words.languages}</svelte:element>
						<p class="skills">{page.content.languages}</p>
					</section>
					{@render contactBlock()}
				</div>
			</div>
		</div>
	{/if}
</article>

<style>
	/* Paper colours and millimetres on purpose: this is print, so it follows no theme. */
	.page {
		position: relative;
		width: 210mm;
		height: 297mm;
		background: #fff;
		color: #383838;
		font:
			300 11.5pt/5.25mm 'Roboto Condensed',
			sans-serif;
		text-align: left;
		hyphens: manual;
		overflow-wrap: break-word;
		print-color-adjust: exact;
	}
	/* The app styles headings too; without this the preview would differ from the PDF. */
	.page * {
		margin: 0;
		padding: 0;
		box-sizing: border-box;
		text-transform: none;
		text-wrap: wrap;
	}
	.cuts {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
	img {
		position: absolute;
		top: 3.7mm;
		left: 0;
		width: 77.7mm;
		height: 77.7mm;
		object-fit: cover;
		clip-path: polygon(0 0, 100% 0, 100% 67.3mm, 0 100%);
	}
	header {
		position: absolute;
		top: 7mm;
		left: 5mm;
		right: 12mm;
	}
	.photo header {
		top: 19.5mm;
		left: 90mm;
	}
	.name {
		font:
			700 28pt/11mm 'Roboto Condensed',
			sans-serif;
		text-transform: uppercase;
	}
	header p {
		font-size: 14pt;
		line-height: 6mm;
		font-style: italic;
	}
	.side,
	.main {
		position: absolute;
	}
	.side {
		top: 48mm;
		bottom: 8mm;
		left: 5mm;
		width: 68mm;
	}
	.main {
		top: 35mm;
		bottom: 8mm;
		left: 90mm;
		width: 108mm;
	}
	.photo .side {
		top: 87.5mm;
	}
	.photo .main {
		top: 78.5mm;
	}
	.letter .side,
	.letter .main {
		bottom: 41mm;
	}
	.letter:not(.photo) .main {
		top: 47mm;
	}
	.cv:not(.more) .side {
		display: flex;
		flex-direction: column;
		gap: 5mm;
		justify-content: space-between;
	}
	.heading {
		margin-bottom: 2mm;
		font:
			700 21.5pt/8mm 'Roboto Condensed',
			sans-serif;
		text-transform: uppercase;
	}
	ul {
		list-style: none;
	}
	.contact {
		display: grid;
		gap: 2mm;
		font-size: 12pt;
		overflow-wrap: anywhere;
	}
	.contact li {
		display: grid;
		grid-template-columns: 6.2mm 1fr;
		gap: 5mm;
		align-items: center;
	}
	.greeting {
		margin-bottom: 4mm;
		font-size: 15pt;
		line-height: 6.5mm;
		font-weight: 400;
	}
	.paragraph,
	.about,
	.skills {
		text-align: justify;
	}
	.paragraph,
	.about {
		text-indent: 3.4mm;
	}
	.paragraph {
		margin-bottom: 2.1mm;
	}
	.letter .main {
		font-size: 13pt;
	}
	.closing {
		margin-top: 5.5mm;
	}
	.about,
	.skills {
		font-size: 11pt;
		line-height: 4.6mm;
	}
	section + section .heading {
		margin-top: 0;
	}
	.main section + section {
		margin-top: 6mm;
	}
	.job {
		display: grid;
		grid-template-columns: 22mm 1fr;
		gap: 2mm;
		margin-top: 2mm;
	}
	.course {
		display: grid;
		grid-template-columns: 19mm 1fr;
		gap: 1.7mm;
		margin-top: 1.5mm;
		font-size: 10pt;
		line-height: 4.4mm;
	}
	.period,
	.role {
		font-weight: 500;
		font-size: 11.5pt;
		line-height: 4.8mm;
	}
	.course .period,
	.course .role {
		font-weight: 400;
		font-size: 11pt;
	}
	.role {
		text-transform: uppercase;
	}
	.employer {
		font-size: 9.5pt;
		line-height: 4.4mm;
		font-style: italic;
		font-weight: 400;
	}
	.job li {
		position: relative;
		padding-left: 2.3mm;
		font-size: 9.7pt;
		line-height: 3.87mm;
	}
	.job li::before {
		content: '-';
		position: absolute;
		left: 0;
	}
	/* Several pages: one column per sheet, wrapped downwards, so that every page keeps its margins. */
	.more {
		height: auto;
		padding: 12mm 12mm 8mm 5mm;
		box-sizing: border-box;
	}
	.more .flow {
		column-count: 1;
		column-height: 277mm;
		column-wrap: wrap;
		row-gap: 20mm;
	}
	.more .columns {
		display: grid;
		grid-template-columns: 68mm 108mm;
		column-gap: 17mm;
		align-items: start;
		padding-top: 23mm;
	}
	.more.photo .columns {
		padding-top: 66.5mm;
	}
	.more .side,
	.more .main {
		position: static;
		grid-row: 1;
		width: auto;
	}
	.more .side {
		grid-column: 1;
		margin-top: 13mm;
	}
	.more.photo .side {
		margin-top: 9mm;
	}
	.more .main {
		grid-column: 2;
	}
	.more .side section + section {
		margin-top: 6mm;
	}
	.more .side section,
	.job {
		break-inside: avoid;
	}
	.heading {
		break-after: avoid;
	}
	.more .cuts {
		height: 297mm;
	}
	.divider {
		position: absolute;
		top: 297mm;
		bottom: 0;
		left: 77.7mm;
		width: 1.4mm;
		background: linear-gradient(90deg, rgb(0 0 0 / 0.22), rgb(0 0 0 / 0));
	}
</style>
