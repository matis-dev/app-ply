<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { siteOf } from '../format';
	import type { ApplicationRecord } from '../schemas';
	import { verdicts } from './verdicts';

	let { record }: { record: ApplicationRecord } = $props();
	const analysis = $derived(record.analysis);
	const verdict = $derived(verdicts[analysis.verdict.recommendation]);
</script>

<article class="stack" aria-label={analysis.company.name}>
	<section class={['notice', verdict.tone]} aria-label={m.sheet_verdict()}>
		<h2>{verdict.label()}</h2>
		<p>{analysis.verdict.note}</p>
	</section>
	<section class="group">
		<h2>{m.sheet_strengths()}</h2>
		<ul>
			{#each analysis.fit.strengths as { point, evidence }, index (index)}
				<li><strong>{point}</strong><span>{m.sheet_evidence({ evidence })}</span></li>
			{:else}
				<li>{m.sheet_no_strengths()}</li>
			{/each}
		</ul>
	</section>
	<section class="group">
		<h2>{m.sheet_hurdles()}</h2>
		<ul>
			{#each analysis.fit.hurdles as { point, detail }, index (index)}
				<li><strong>{point}</strong><span>{detail}</span></li>
			{:else}
				<li>{m.sheet_no_hurdles()}</li>
			{/each}
		</ul>
	</section>
	<section class="group">
		<h2>{m.sheet_company()}</h2>
		<p>{analysis.company.summary}</p>
		{#if record.research?.findings.length}
			<h3>{m.sheet_web()}</h3>
			<ul class="plain">
				{#each record.research.findings as { text, url }, index (index)}
					<li>
						{text}
						<a href={url} target="_blank" rel="external noreferrer">{siteOf(url)}</a>
					</li>
				{/each}
			</ul>
		{:else}
			<p class="hint">{record.research ? m.sheet_web_nothing() : m.sheet_web_missing()}</p>
		{/if}
	</section>
	<section class="group">
		<h2>{m.sheet_job()}</h2>
		<ul class="plain">
			{#each analysis.role.focus as item, index (index)}<li>{item}</li>{/each}
		</ul>
	</section>
	<details>
		<summary>{m.sheet_snapshot()}</summary>
		<p class="snapshot">{record.postingText}</p>
	</details>
</article>

<style>
	article {
		max-width: 72ch;
		overflow-wrap: anywhere;
	}
	h2 {
		font-size: var(--step-2);
	}
	h3 {
		margin-top: var(--space-2);
		font: 600 var(--step-1) / 1.3 var(--font-body);
	}
	.notice p {
		color: var(--text);
	}
	ul {
		display: grid;
		gap: var(--space-3);
		list-style: none;
	}
	ul.plain {
		gap: var(--space-1);
		padding-left: 1.2rem;
		list-style: disc;
	}
	li strong,
	li span {
		display: block;
	}
	li strong {
		font-weight: 600;
	}
	li span {
		color: var(--text-muted);
	}
	.snapshot {
		margin-top: var(--space-3);
		color: var(--text-muted);
		font-size: var(--step-0);
		white-space: pre-wrap;
	}
</style>
