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
	const cvContacts = $derived(
		[contact.email, contact.phone, address, contact.linkedin, contact.website].filter(Boolean)
	);
	const letterContacts = $derived(
		[
			contact.email,
			contact.phone,
			contact.street,
			contact.city,
			contact.linkedin,
			contact.website
		].filter(Boolean)
	);
	const paragraphs = $derived(
		page.type === 'cv' ? page.content.summary.split(/\n+/).filter((line) => line.trim()) : []
	);
	const employerOf = (employer: string, place: string) =>
		[employer, place].filter(Boolean).join(' · ');
</script>

<article class={['page', page.type, { photo: page.photo, more }]} lang={page.language}>
	<div class="edge" aria-hidden="true"></div>
	<div class="inner">
		<header class={['masthead', { wide: page.type === 'letter' || cvContacts.length === 0 }]}>
			<div class="identity">
				{#if page.photo}<img class="portrait" src={page.photo} alt="" data-part="photo" />{/if}
				<div data-part="name">
					<svelte:element this={main} class="name">{page.content.name}</svelte:element>
					{#if page.content.title}<p class="role">{page.content.title}</p>{/if}
				</div>
			</div>
			{#if page.type === 'cv' && cvContacts.length > 0}
				<ul class="contact-ledger" data-part="contact">
					{#each cvContacts as line, index (index)}<li>{line}</li>{/each}
				</ul>
			{/if}
		</header>

		{#if page.type === 'letter'}
			<div class={['columns', { alone: letterContacts.length === 0 }]}>
				<div class="letter-main" data-fit>
					<p class="greeting">{page.content.greeting}</p>
					{#each page.content.body.split(/\n\s*\n/) as paragraph, index (index)}
						<p class="paragraph">{paragraph}</p>
					{/each}
					<div class="closing">
						<p>{page.content.closing}</p>
						<p class="signature">{page.content.name}</p>
					</div>
				</div>
				{#if letterContacts.length > 0}
					<aside class="rail" data-fit>
						<section>
							<svelte:element this={section} class="heading">{words.contact}</svelte:element>
							<ul class="rail-meta">
								{#each letterContacts as line, index (index)}<li>{line}</li>{/each}
							</ul>
						</section>
					</aside>
				{/if}
			</div>
		{:else}
			<div class="columns">
				<div class="main" data-fit>
					{#if page.content.jobs.length > 0}
						<svelte:element this={section} class="heading" data-part="jobs">
							{words.experience}
						</svelte:element>
						{#each page.content.jobs as job (job.id)}
							<div class="job" data-part="jobs">
								<p class="date">{formatPeriod(job, page.language)}</p>
								<div>
									<p class="job-role">{job.title}</p>
									{#if employerOf(job.employer, job.place)}
										<p class="employer">{employerOf(job.employer, job.place)}</p>
									{/if}
									{#if job.bullets.length > 0}
										<ul class="bullets">
											{#each job.bullets as bullet, index (index)}<li>{bullet}</li>{/each}
										</ul>
									{/if}
								</div>
							</div>
						{/each}
					{/if}
				</div>
				<aside class="rail" data-fit>
					{#if paragraphs.length > 0}
						<section class="about" data-part="about">
							<svelte:element this={section} class="heading">{words.about}</svelte:element>
							{#each paragraphs as paragraph, index (index)}<p>{paragraph}</p>{/each}
						</section>
					{/if}
					{#if page.content.education.length > 0}
						<section data-part="education">
							<svelte:element this={section} class="heading">{words.education}</svelte:element>
							{#each page.content.education as course, index (index)}
								<div class="edu-item">
									<p class="date">{formatPeriod(course, page.language)}</p>
									<p class="edu-title">{course.title}</p>
									{#if course.place}<p class="edu-place">{course.place}</p>{/if}
								</div>
							{/each}
						</section>
					{/if}
					{#each page.content.skills as group, index (index)}
						<section data-part="skills">
							<svelte:element this={section} class="heading">{group.name}</svelte:element>
							<p class="skills">{group.items.join(', ')}</p>
						</section>
					{/each}
					{#if page.content.languages.trim()}
						<section data-part="languages">
							<svelte:element this={section} class="heading">{words.languages}</svelte:element>
							<p class="skills">{page.content.languages}</p>
						</section>
					{/if}
				</aside>
			</div>
		{/if}
	</div>
</article>

<style>
	/* structure: ruled asymmetric grid (experience left) · palette: prussian-cobalt/slate-ink on white
	   type: IBM Plex Sans + tabular numerals · signature: razor top bar + tabular date track */
	.page {
		--ink: #111827;
		--body-ink: #1f2937;
		--muted: #4b5563;
		--rule: #d1d5db;
		--hairline: #e5e7eb;
		--accent: #1d4ed8;
		position: relative;
		width: 210mm;
		height: 297mm;
		background: #fff;
		color: var(--ink);
		font:
			400 8.8pt / 3.85mm 'IBM Plex Sans',
			sans-serif;
		text-align: left;
		hyphens: manual;
		overflow-wrap: break-word;
		print-color-adjust: exact;
	}
	/* The app styles headings and lists too; without this the preview would differ from the PDF. */
	.page * {
		margin: 0;
		padding: 0;
		box-sizing: border-box;
		text-transform: none;
		text-wrap: wrap;
	}
	.page ul {
		list-style: none;
	}
	.edge {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: 2.4mm;
		background: var(--accent);
	}
	.inner {
		position: absolute;
		inset: 12mm 14mm;
		display: flex;
		flex-direction: column;
	}
	.masthead {
		display: grid;
		grid-template-columns: 1fr 56mm;
		gap: 7mm;
		align-items: start;
		padding-bottom: 5mm;
		border-bottom: 0.65mm solid var(--ink);
		flex: 0 0 auto;
	}
	.masthead.wide {
		grid-template-columns: 1fr;
	}
	.identity {
		display: flex;
		gap: 5.5mm;
		align-items: center;
	}
	.portrait {
		width: 23mm;
		height: 23mm;
		object-fit: cover;
		flex: 0 0 auto;
	}
	.name {
		font:
			700 23pt / 8.8mm 'IBM Plex Sans',
			sans-serif;
		letter-spacing: -0.025em;
		color: var(--ink);
	}
	.role {
		margin-top: 1.5mm;
		font:
			500 10.8pt / 4.4mm 'IBM Plex Sans',
			sans-serif;
		color: var(--accent);
	}
	.contact-ledger {
		font-size: 8.1pt;
		line-height: 3.9mm;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		border-left: 0.3mm solid var(--rule);
		padding-left: 5mm;
		overflow-wrap: anywhere;
	}
	.columns {
		margin-top: 5.5mm;
		display: grid;
		grid-template-columns: 118mm 1fr;
		gap: 7mm;
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
	}
	.letter .columns {
		margin-top: 9mm;
	}
	.columns.alone {
		grid-template-columns: 1fr;
	}
	.main,
	.rail,
	.letter-main {
		min-height: 0;
		overflow: hidden;
	}
	.rail {
		border-left: 0.3mm solid var(--rule);
		padding-left: 5.5mm;
		display: flex;
		flex-direction: column;
		gap: 5mm;
	}
	.heading {
		display: flex;
		align-items: center;
		gap: 2.2mm;
		font:
			700 9.6pt / 4mm 'IBM Plex Sans',
			sans-serif;
		letter-spacing: -0.01em;
		color: var(--ink);
		margin-bottom: 2.4mm;
	}
	.heading::before {
		content: '';
		display: inline-block;
		width: 2.6mm;
		height: 0.8mm;
		background: var(--accent);
		flex-shrink: 0;
	}
	.job {
		display: grid;
		grid-template-columns: 20mm 1fr;
		gap: 3mm;
	}
	.job + .job {
		margin-top: 3.3mm;
		padding-top: 3.1mm;
		border-top: 0.2mm solid var(--hairline);
	}
	.date {
		font-size: 8.1pt;
		line-height: 4mm;
		font-weight: 500;
		color: var(--accent);
		font-variant-numeric: tabular-nums;
	}
	.job-role {
		font-weight: 600;
		font-size: 9.4pt;
		line-height: 4mm;
		color: var(--ink);
	}
	.employer {
		font-size: 8.4pt;
		line-height: 3.8mm;
		color: var(--muted);
		margin-bottom: 1mm;
	}
	.bullets li {
		position: relative;
		padding-left: 2.8mm;
		font-size: 8.45pt;
		line-height: 3.65mm;
		color: var(--body-ink);
	}
	.bullets li::before {
		content: '';
		position: absolute;
		left: 0;
		top: 1.55mm;
		width: 1mm;
		height: 1mm;
		background: var(--muted);
	}
	.about p {
		font-size: 8.5pt;
		line-height: 3.95mm;
		color: var(--body-ink);
	}
	.about p + p {
		margin-top: 1.8mm;
	}
	.edu-item + .edu-item {
		margin-top: 2.4mm;
	}
	.edu-title {
		font-weight: 600;
		font-size: 8.6pt;
		line-height: 3.8mm;
	}
	.edu-place {
		font-size: 8.1pt;
		line-height: 3.6mm;
		color: var(--muted);
	}
	.skills {
		font-size: 8.3pt;
		line-height: 3.85mm;
		color: var(--body-ink);
	}
	.letter-main {
		font-size: 9.8pt;
		line-height: 5.15mm;
		color: var(--body-ink);
	}
	.greeting {
		font-weight: 600;
		font-size: 10.6pt;
		line-height: 5.15mm;
		color: var(--ink);
		margin-bottom: 5mm;
	}
	.paragraph {
		margin-bottom: 3.8mm;
	}
	.closing {
		margin-top: 7mm;
	}
	.signature {
		margin-top: 1.8mm;
		font-weight: 700;
		color: var(--ink);
	}
	.rail-meta {
		font-size: 8.3pt;
		line-height: 4.3mm;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		overflow-wrap: anywhere;
	}
	.rail-meta li + li {
		margin-top: 1.2mm;
	}
	/* Several pages: one column per sheet, wrapped downwards, so that every page keeps its margins. */
	.more {
		height: auto;
		padding: 12mm 14mm;
		box-sizing: border-box;
	}
	.more .inner {
		position: static;
		display: block;
		column-count: 1;
		column-height: 273mm;
		column-wrap: wrap;
		row-gap: 24mm;
	}
	.more .columns,
	.more .main,
	.more .rail {
		overflow: visible;
	}
	.more .rail {
		display: block;
	}
	.more .rail section + section {
		margin-top: 5mm;
	}
	.more .rail section,
	.job {
		break-inside: avoid;
	}
	.heading {
		break-after: avoid;
	}
</style>
