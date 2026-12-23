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
	const contactItems = $derived(
		[contact.email, contact.phone, address, contact.linkedin, contact.website].filter(Boolean)
	);
	const more = $derived(page.type === 'cv' && page.length === 'more');
	const senderLines = $derived(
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
	const hasSkills = $derived(
		page.type === 'cv' && (page.content.skills.length > 0 || Boolean(page.content.languages.trim()))
	);
	const orgOf = (employer: string, place: string) => [employer, place].filter(Boolean).join(', ');
</script>

<article class={['page', page.type, { photo: page.photo, more }]} lang={page.language}>
	<div class="topbar" aria-hidden="true"></div>
	<div class="inner">
		<header class="masthead">
			<div>
				<svelte:element this={main} class="name" data-part="name">
					{page.content.name}
				</svelte:element>
				{#if page.content.title}<p class="role" data-part="name">{page.content.title}</p>{/if}
				{#if page.type === 'cv' && contactItems.length > 0}
					<ul class="contact-inline" data-part="contact">
						{#each contactItems as item, index (index)}<li>{item}</li>{/each}
					</ul>
				{/if}
			</div>
			{#if page.photo}<img class="portrait" src={page.photo} alt="" data-part="photo" />{/if}
		</header>

		{#if page.type === 'letter'}
			<div class={['letter-grid', { alone: senderLines.length === 0 }]}>
				{#if senderLines.length > 0}
					<aside class="sender-rail" data-fit>
						<svelte:element this={section} class="rail-heading">{words.contact}</svelte:element>
						{#each senderLines as line, index (index)}<p>{line}</p>{/each}
					</aside>
				{/if}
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
			</div>
		{:else}
			<div class="body" data-fit>
				{#if paragraphs.length > 0}
					<section class="band" data-part="about">
						<svelte:element this={section} class="heading">{words.about}</svelte:element>
						<div class="about">
							{#each paragraphs as paragraph, index (index)}<p>{paragraph}</p>{/each}
						</div>
					</section>
				{/if}
				{#if page.content.jobs.length > 0}
					<section class="band" data-part="jobs">
						<svelte:element this={section} class="heading">{words.experience}</svelte:element>
						<div>
							{#each page.content.jobs as job (job.id)}
								<div class="job">
									<div class="job-head">
										<p class="job-title">
											{job.title}{#if orgOf(job.employer, job.place)}<span class="muted">
													· {orgOf(job.employer, job.place)}
												</span>{/if}
										</p>
										<p class="period">{formatPeriod(job, page.language)}</p>
									</div>
									{#if job.bullets.length > 0}
										<ul class="bullets">
											{#each job.bullets as bullet, index (index)}<li>{bullet}</li>{/each}
										</ul>
									{/if}
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if page.content.education.length > 0}
					<section class="band" data-part="education">
						<svelte:element this={section} class="heading">{words.education}</svelte:element>
						<div>
							{#each page.content.education as course, index (index)}
								<div class="edu-row">
									<p>
										<strong>{course.title}</strong>{#if course.place}<span class="muted">
												· {course.place}
											</span>{/if}
									</p>
									<p class="period">{formatPeriod(course, page.language)}</p>
								</div>
							{/each}
						</div>
					</section>
				{/if}
				{#if hasSkills}
					<section class="band">
						<svelte:element this={section} class="heading">{words.skills}</svelte:element>
						<dl class="kv">
							{#each page.content.skills as group, index (index)}
								<dt data-part="skills">{group.name}</dt>
								<dd data-part="skills">{group.items.join(', ')}</dd>
							{/each}
							{#if page.content.languages.trim()}
								<dt data-part="languages">{words.languages}</dt>
								<dd data-part="languages">{page.content.languages}</dd>
							{/if}
						</dl>
					</section>
				{/if}
			</div>
		{/if}
	</div>
</article>

<style>
	/* structure: left-rail monograph · palette: bordeaux/warm-ink on white
	   type: Source Serif 4 / IBM Plex Sans · signature: double-rule masthead + left section rail */
	.page {
		--ink: #1c1917;
		--body-ink: #292524;
		--muted: #57534e;
		--rule: #d6d3d1;
		--accent: #7a2036;
		position: relative;
		width: 210mm;
		height: 297mm;
		background: #fff;
		color: var(--ink);
		font:
			400 9.1pt / 4.05mm 'IBM Plex Sans',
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
	.topbar {
		position: absolute;
		top: 0;
		left: 0;
		right: 0;
		height: 1.8mm;
		background: var(--accent);
	}
	.inner {
		position: absolute;
		inset: 12mm 16mm;
		display: flex;
		flex-direction: column;
	}
	.masthead {
		position: relative;
		display: flex;
		justify-content: space-between;
		align-items: flex-end;
		gap: 8mm;
		padding-bottom: 4.5mm;
		border-bottom: 0.55mm solid var(--accent);
		flex: 0 0 auto;
	}
	.masthead::after {
		content: '';
		position: absolute;
		left: 0;
		right: 0;
		bottom: -1.5mm;
		height: 0.2mm;
		background: var(--rule);
	}
	.name {
		font:
			600 24pt / 9.2mm 'Source Serif 4',
			Georgia,
			serif;
		letter-spacing: -0.015em;
		color: var(--ink);
	}
	.role {
		margin-top: 1.2mm;
		font:
			500 10.5pt / 4.4mm 'IBM Plex Sans',
			sans-serif;
		color: var(--accent);
	}
	.contact-inline {
		margin-top: 3mm;
		display: flex;
		flex-wrap: wrap;
		gap: 0.8mm 4.2mm;
		font-size: 8.3pt;
		line-height: 3.6mm;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.portrait {
		width: 24mm;
		height: 29mm;
		object-fit: cover;
		flex: 0 0 auto;
		border: 0.3mm solid var(--rule);
	}
	.body {
		margin-top: 6mm;
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
	}
	.band {
		display: grid;
		grid-template-columns: 37mm 1fr;
		gap: 6mm;
		padding-bottom: 3.6mm;
		margin-bottom: 3.6mm;
		border-bottom: 0.2mm solid var(--rule);
	}
	.band:last-child {
		border-bottom: 0;
		padding-bottom: 0;
		margin-bottom: 0;
	}
	.heading {
		font:
			600 10.5pt / 4.3mm 'Source Serif 4',
			Georgia,
			serif;
		color: var(--accent);
		padding-top: 0.2mm;
	}
	.about p + p {
		margin-top: 1.6mm;
	}
	.job + .job {
		margin-top: 3.1mm;
	}
	.job-head {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 4mm;
	}
	.job-title {
		font-weight: 600;
		font-size: 9.4pt;
		line-height: 4mm;
		color: var(--ink);
	}
	.muted {
		font-weight: 400;
		color: var(--muted);
	}
	.period {
		font-size: 8.3pt;
		line-height: 4mm;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		flex-shrink: 0;
	}
	.bullets {
		margin-top: 1mm;
	}
	.bullets li {
		position: relative;
		padding-left: 3.2mm;
		font-size: 8.6pt;
		line-height: 3.65mm;
		color: var(--body-ink);
	}
	.bullets li::before {
		content: '–';
		position: absolute;
		left: 0;
		color: var(--accent);
	}
	.edu-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 4mm;
		font-size: 8.9pt;
		line-height: 4.1mm;
	}
	.edu-row + .edu-row {
		margin-top: 1.5mm;
	}
	.kv {
		display: grid;
		grid-template-columns: 27mm 1fr;
		gap: 1.6mm 4mm;
		font-size: 8.7pt;
		line-height: 3.85mm;
	}
	.kv dt {
		font-weight: 600;
		color: var(--ink);
	}
	.kv dd {
		color: var(--body-ink);
	}
	.letter-grid {
		margin-top: 10mm;
		display: grid;
		grid-template-columns: 42mm 1fr;
		gap: 9mm;
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
	}
	.letter-grid.alone {
		grid-template-columns: 1fr;
	}
	.sender-rail {
		min-height: 0;
		overflow: hidden;
		font-size: 8.4pt;
		line-height: 4.3mm;
		color: var(--muted);
		border-right: 0.2mm solid var(--rule);
		padding-right: 6mm;
		overflow-wrap: anywhere;
		font-variant-numeric: tabular-nums;
	}
	.rail-heading {
		font:
			600 9.5pt / 4.2mm 'Source Serif 4',
			Georgia,
			serif;
		color: var(--accent);
		margin-bottom: 2.5mm;
	}
	.sender-rail p + p {
		margin-top: 1.4mm;
	}
	.letter-main {
		min-height: 0;
		overflow: hidden;
		font-size: 10pt;
		line-height: 5.15mm;
		color: var(--ink);
	}
	.greeting {
		font:
			600 11pt / 5.2mm 'Source Serif 4',
			Georgia,
			serif;
		margin-bottom: 5mm;
	}
	.paragraph {
		margin-bottom: 3.8mm;
	}
	.closing {
		margin-top: 7mm;
	}
	.signature {
		margin-top: 2mm;
		font:
			600 11pt / 5mm 'Source Serif 4',
			Georgia,
			serif;
	}
	/* Several pages: one column per sheet, wrapped downwards, so that every page keeps its margins. */
	.more {
		height: auto;
		padding: 12mm 16mm;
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
	.more .body {
		overflow: visible;
	}
	/* A grid inside a grid moves on to the next page too early. */
	.more .band {
		position: relative;
		display: block;
		padding-left: 43mm;
	}
	.more .heading {
		position: absolute;
		left: 0;
		width: 37mm;
	}
	.job,
	.edu-row,
	.kv dt,
	.kv dd {
		break-inside: avoid;
	}
</style>
