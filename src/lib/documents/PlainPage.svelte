<svelte:options css="injected" />

<script lang="ts">
	import type { DocumentPageData } from '../schemas';
	import { formatPeriod, labels } from './labels';

	let { page, level }: { page: DocumentPageData; level: 1 | 2 } = $props();
	const words = $derived(labels[page.language]);
	const contact = $derived(page.content.contact);
	const main = $derived(`h${level}`);
	const section = $derived(`h${level + 1}`);
	const address = $derived([contact.street, contact.city].filter(Boolean).join(', '));
	const more = $derived(page.type === 'cv' && page.length === 'more');
	const details = $derived(
		[contact.email, contact.phone, address, contact.linkedin, contact.website].filter(Boolean)
	);
</script>

<!-- One column in reading order, for application systems that misread side-by-side columns. -->
<article class={['page', page.type, { more }]} lang={page.language}>
	<div class="content" data-fit>
		<header>
			{#if page.photo}<img src={page.photo} alt="" data-part="photo" />{/if}
			<div>
				<svelte:element this={main} class="name" data-part="name">
					{page.content.name}
				</svelte:element>
				<p class="title" data-part="name">{page.content.title}</p>
				<p data-part="contact">{details.join(' · ')}</p>
			</div>
		</header>
		{#if page.type === 'letter'}
			<p class="paragraph">{page.content.greeting}</p>
			{#each page.content.body.split(/\n\s*\n/) as paragraph, index (index)}
				<p class="paragraph">{paragraph}</p>
			{/each}
			<p>{page.content.closing}<br />{page.content.name}</p>
		{:else}
			<svelte:element this={section} class="heading" data-part="about">
				{words.about}
			</svelte:element>
			<p data-part="about">{page.content.summary}</p>
			<svelte:element this={section} class="heading" data-part="jobs">
				{words.experience}
			</svelte:element>
			{#each page.content.jobs as job (job.id)}
				<div class="job" data-part="jobs">
					<p class="role">
						{[job.title, job.employer, job.place].filter(Boolean).join(', ')} ({formatPeriod(
							job,
							page.language
						)})
					</p>
					<ul>
						{#each job.bullets as bullet, index (index)}<li>{bullet}</li>{/each}
					</ul>
				</div>
			{/each}
			<svelte:element this={section} class="heading" data-part="education">
				{words.education}
			</svelte:element>
			{#each page.content.education as course, index (index)}
				<p data-part="education">
					{[course.title, course.place].filter(Boolean).join(', ')} ({formatPeriod(
						course,
						page.language
					)})
				</p>
			{/each}
			{#each page.content.skills as { name, items }, index (index)}
				<svelte:element this={section} class="heading" data-part="skills">{name}</svelte:element>
				<p data-part="skills">{items.join(', ')}</p>
			{/each}
			<svelte:element this={section} class="heading" data-part="languages">
				{words.languages}
			</svelte:element>
			<p data-part="languages">{page.content.languages}</p>
		{/if}
	</div>
</article>

<style>
	.page {
		position: relative;
		width: 210mm;
		height: 297mm;
		background: #fff;
		color: #222;
		font:
			400 10.5pt/4.4mm 'Roboto Condensed',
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
	.letter {
		font-size: 11.5pt;
		line-height: 5.6mm;
	}
	.content {
		position: absolute;
		inset: 14mm 20mm;
	}
	header {
		display: flex;
		gap: 8mm;
		align-items: center;
		margin-bottom: 5mm;
	}
	.letter header {
		margin-bottom: 14mm;
	}
	img {
		width: 30mm;
		height: 30mm;
		object-fit: cover;
	}
	.name {
		font:
			700 22pt/9mm 'Roboto Condensed',
			sans-serif;
	}
	.title {
		font-weight: 600;
	}
	.paragraph {
		margin-bottom: 4mm;
	}
	.heading {
		margin: 3mm 0 1mm;
		border-bottom: 0.3mm solid #222;
		font:
			700 12.5pt/5.5mm 'Roboto Condensed',
			sans-serif;
	}
	.role {
		margin-top: 1mm;
		font-weight: 600;
	}
	.page ul {
		padding-left: 4.5mm;
		list-style: disc;
	}
	/* Several pages: one column per sheet, wrapped downwards, so that every page keeps its margins. */
	.more {
		height: auto;
		padding: 14mm 20mm;
		box-sizing: border-box;
	}
	.more .content {
		position: static;
		column-count: 1;
		column-height: 269mm;
		column-wrap: wrap;
		row-gap: 28mm;
	}
	.job {
		break-inside: avoid;
	}
	.heading {
		break-after: avoid;
	}
</style>
