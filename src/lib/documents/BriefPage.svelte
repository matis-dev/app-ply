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
	const paragraphs = $derived(
		page.type === 'cv' ? page.content.summary.split(/\n+/).filter((line) => line.trim()) : []
	);
	const hasSkills = $derived(
		page.type === 'cv' && (page.content.skills.length > 0 || Boolean(page.content.languages.trim()))
	);
	const placeOf = (employer: string, place: string) => [employer, place].filter(Boolean).join(', ');
</script>

<!-- One column in reading order, for automated application systems without giving up layout craft. -->
<article class={['page', page.type, { photo: page.photo, more }]} lang={page.language}>
	<div class="flow">
		<header class="band">
			<div>
				<svelte:element this={main} class="name" data-part="name">
					{page.content.name}
				</svelte:element>
				{#if page.content.title}<p class="role" data-part="name">{page.content.title}</p>{/if}
				{#if contactItems.length > 0}
					<ul class="contacts" data-part="contact">
						{#each contactItems as item, index (index)}<li>{item}</li>{/each}
					</ul>
				{/if}
			</div>
			{#if page.photo}<img class="portrait" src={page.photo} alt="" data-part="photo" />{/if}
		</header>

		<div class="content" data-fit>
			{#if page.type === 'letter'}
				<p class="greeting">{page.content.greeting}</p>
				{#each page.content.body.split(/\n\s*\n/) as paragraph, index (index)}
					<p class="paragraph">{paragraph}</p>
				{/each}
				<div class="closing">
					<p>{page.content.closing}</p>
					<p class="signature">{page.content.name}</p>
				</div>
			{:else}
				{#if paragraphs.length > 0}
					<section class="sec summary" data-part="about">
						<svelte:element this={section} class="heading">{words.about}</svelte:element>
						{#each paragraphs as paragraph, index (index)}<p>{paragraph}</p>{/each}
					</section>
				{/if}
				{#if page.content.jobs.length > 0}
					<section class="sec" data-part="jobs">
						<svelte:element this={section} class="heading">{words.experience}</svelte:element>
						{#each page.content.jobs as job (job.id)}
							<div class="job">
								<div class="row">
									<p class="job-role">
										{job.title}{#if placeOf(job.employer, job.place)}<span class="place">
												— {placeOf(job.employer, job.place)}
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
					</section>
				{/if}
				{#if page.content.education.length > 0}
					<section class="sec" data-part="education">
						<svelte:element this={section} class="heading">{words.education}</svelte:element>
						{#each page.content.education as course, index (index)}
							<div class="edu-row">
								<p>
									<strong>{course.title}</strong>{#if course.place}<span class="place">
											— {course.place}
										</span>{/if}
								</p>
								<p class="period">{formatPeriod(course, page.language)}</p>
							</div>
						{/each}
					</section>
				{/if}
				{#if hasSkills}
					<section class="sec">
						<svelte:element this={section} class="heading">{words.skills}</svelte:element>
						<dl class="skill-table">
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
			{/if}
		</div>
	</div>
</article>

<style>
	/* structure: single-column linear ATS + stone masthead band · palette: deep-pine/warm-stone on white
	   type: Source Serif 4 name / IBM Plex Sans · signature: tinted masthead band with executive single-column hierarchy */
	.page {
		--ink: #182220;
		--body-ink: #24302d;
		--muted: #52615c;
		--band: #f3f2ed;
		--rule: #d4dad7;
		--accent: #1b4d3e;
		position: relative;
		width: 210mm;
		height: 297mm;
		display: flex;
		flex-direction: column;
		background: #fff;
		color: var(--ink);
		font:
			400 8.8pt / 3.8mm 'IBM Plex Sans',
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
	.flow {
		display: contents;
	}
	.band {
		background: var(--band);
		border-bottom: 0.55mm solid var(--accent);
		padding: 10mm 16mm 8.5mm;
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 7mm;
		flex: 0 0 auto;
	}
	.name {
		font:
			600 22pt / 8.5mm 'Source Serif 4',
			Georgia,
			serif;
		letter-spacing: -0.015em;
		color: var(--ink);
	}
	.role {
		margin-top: 1mm;
		font:
			500 10.2pt / 4.2mm 'IBM Plex Sans',
			sans-serif;
		color: var(--accent);
	}
	.contacts {
		margin-top: 3mm;
		display: flex;
		flex-wrap: wrap;
		gap: 0.8mm 5mm;
		font-size: 8.2pt;
		line-height: 3.6mm;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}
	.portrait {
		width: 22mm;
		height: 26mm;
		object-fit: cover;
		border-radius: 1.2mm;
		border: 0.3mm solid var(--rule);
		flex: 0 0 auto;
	}
	.content {
		flex: 1 1 auto;
		min-height: 0;
		overflow: hidden;
		padding: 6.5mm 16mm 11mm;
	}
	.letter .content {
		padding: 12mm 22mm 14mm;
		font-size: 10.2pt;
		line-height: 5.3mm;
		color: var(--body-ink);
	}
	.sec {
		margin-bottom: 3.6mm;
	}
	.sec:last-child {
		margin-bottom: 0;
	}
	.heading {
		font:
			700 9.4pt / 4mm 'IBM Plex Sans',
			sans-serif;
		color: var(--accent);
		padding-bottom: 1mm;
		margin-bottom: 2mm;
		border-bottom: 0.3mm solid var(--rule);
	}
	.summary p + p {
		margin-top: 1.2mm;
	}
	.job + .job {
		margin-top: 2.7mm;
	}
	.row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 5mm;
	}
	.job-role {
		font-weight: 600;
		font-size: 9.1pt;
		line-height: 3.9mm;
		color: var(--ink);
	}
	.place {
		font-weight: 400;
		color: var(--muted);
	}
	.period {
		font-size: 8.2pt;
		line-height: 3.9mm;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
		white-space: nowrap;
		flex-shrink: 0;
	}
	.bullets {
		margin-top: 0.7mm;
	}
	.bullets li {
		position: relative;
		padding-left: 3.4mm;
		font-size: 8.4pt;
		line-height: 3.55mm;
		color: var(--body-ink);
	}
	.bullets li::before {
		content: '•';
		position: absolute;
		left: 0.6mm;
		color: var(--accent);
	}
	.edu-row {
		display: flex;
		justify-content: space-between;
		align-items: baseline;
		gap: 4mm;
		font-size: 8.6pt;
		line-height: 3.9mm;
	}
	.edu-row + .edu-row {
		margin-top: 1mm;
	}
	.skill-table {
		display: grid;
		grid-template-columns: 28mm 1fr;
		gap: 1.3mm 4mm;
		font-size: 8.5pt;
		line-height: 3.65mm;
	}
	.skill-table dt {
		font-weight: 600;
		color: var(--ink);
	}
	.skill-table dd {
		color: var(--body-ink);
	}
	.greeting {
		font-weight: 600;
		font-size: 10.8pt;
		line-height: 5.3mm;
		color: var(--ink);
		margin-bottom: 5mm;
	}
	.paragraph {
		margin-bottom: 4mm;
	}
	.closing {
		margin-top: 7.5mm;
	}
	.signature {
		margin-top: 1.8mm;
		font:
			600 11pt / 5mm 'Source Serif 4',
			Georgia,
			serif;
		color: var(--ink);
	}
	/* Several pages: one column per sheet, wrapped downwards, so that every page keeps its margins. */
	.more {
		display: block;
		height: auto;
		padding: 11mm 16mm;
		box-sizing: border-box;
	}
	.more .flow {
		display: block;
		column-count: 1;
		column-height: 275mm;
		column-wrap: wrap;
		row-gap: 22mm;
	}
	.more .band {
		margin: -11mm -16mm 0;
	}
	.more .content {
		padding: 6.5mm 0 0;
		overflow: visible;
	}
	.job,
	.edu-row,
	.skill-table dt,
	.skill-table dd {
		break-inside: avoid;
	}
	.heading {
		break-after: avoid;
	}
</style>
