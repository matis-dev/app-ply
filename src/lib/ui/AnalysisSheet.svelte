<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate } from '../format';
	import type { ApplicationRecord } from '../schemas';
	import Sheet from './Sheet.svelte';

	let { record }: { record: ApplicationRecord } = $props();
	const analysis = $derived(record.analysis);
	const verdicts = { apply: m.verdict_apply, consider: m.verdict_consider, skip: m.verdict_skip };
</script>

<Sheet title={analysis.company.name} subtitle={analysis.role.title}>
	{#snippet aside()}
		<div class="stamp">
			<strong>{verdicts[analysis.verdict.recommendation]()}</strong>
			<time datetime={record.createdAt}>{formatDate(record.createdAt)}</time>
		</div>
		<dl>
			<div>
				<dt>{m.sheet_location()}</dt>
				<dd>{analysis.role.location}</dd>
			</div>
			<div>
				<dt>{m.sheet_schedule()}</dt>
				<dd>{analysis.role.schedule}</dd>
			</div>
			<div>
				<dt>{m.sheet_stack()}</dt>
				<dd>{analysis.role.stack.join(', ') || m.sheet_none()}</dd>
			</div>
			<div>
				<dt>{m.sheet_language()}</dt>
				<dd>{analysis.language.recommended}</dd>
				<dd class="hint">{analysis.language.reason}</dd>
			</div>
			{#if record.url}
				<div>
					<dt>{m.sheet_posting()}</dt>
					<dd>
						<a href={record.url} target="_blank" rel="external noreferrer">
							{m.sheet_open_posting()}
						</a>
					</dd>
				</div>
			{/if}
		</dl>
	{/snippet}

	<section>
		<h3>{m.sheet_verdict()}</h3>
		<p>{analysis.verdict.note}</p>
	</section>
	<section>
		<h3>{m.sheet_company()}</h3>
		<p>{analysis.company.summary}</p>
	</section>
	<section>
		<h3>{m.sheet_job()}</h3>
		<ul>
			{#each analysis.role.focus as item, index (index)}<li>{item}</li>{/each}
		</ul>
	</section>
	<section>
		<h3>{m.sheet_strengths()}</h3>
		<ul>
			{#each analysis.fit.strengths as { point, evidence }, index (index)}
				<li><strong>{point}</strong><span>{m.sheet_evidence({ evidence })}</span></li>
			{:else}
				<li>{m.sheet_no_strengths()}</li>
			{/each}
		</ul>
	</section>
	<section>
		<h3>{m.sheet_hurdles()}</h3>
		<ul>
			{#each analysis.fit.hurdles as { point, detail }, index (index)}
				<li><strong>{point}</strong><span>{detail}</span></li>
			{:else}
				<li>{m.sheet_no_hurdles()}</li>
			{/each}
		</ul>
	</section>
	<details>
		<summary>{m.sheet_snapshot()}</summary>
		<p class="snapshot">{record.postingText}</p>
	</details>
</Sheet>

<style>
	.stamp {
		display: grid;
		justify-self: start;
		padding: var(--space-2) var(--space-4);
		border: 2px solid var(--text);
		outline: 1px solid var(--text);
		outline-offset: 2px;
		font-family: var(--font-display);
		text-align: center;
		rotate: -3deg;
	}
	.stamp strong {
		font-size: var(--step-2);
		text-transform: uppercase;
	}
	dl,
	section,
	ul,
	li {
		display: grid;
		gap: var(--space-2);
	}
	dl {
		gap: var(--space-4);
	}
	dt {
		font: 700 var(--step-1) / 1.3 var(--font-display);
		text-transform: uppercase;
	}
	ul {
		gap: var(--space-3);
		list-style: none;
	}
	li {
		gap: 0;
	}
	li span {
		color: var(--text-muted);
	}
	summary {
		min-height: 1.5rem;
		font-weight: 600;
		cursor: pointer;
	}
	.snapshot {
		margin-top: var(--space-3);
		color: var(--text-muted);
		font-size: var(--step-0);
		white-space: pre-wrap;
	}
</style>
