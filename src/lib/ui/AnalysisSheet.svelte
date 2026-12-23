<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { siteOf } from '../format';
	import type { ApplicationRecord } from '../schemas';
	import { verdicts } from './verdicts';

	let { record }: { record: ApplicationRecord } = $props();
	const uid = $props.id();
	const analysis = $derived(record.analysis);
	const verdict = $derived(verdicts[analysis.verdict.recommendation]);

	let toggles = $state<Record<string, boolean>>({});

	function isOpen(key: string, initial = true): boolean {
		return toggles[`${record.id}:${key}`] ?? initial;
	}

	function toggle(key: string, initial = true) {
		toggles[`${record.id}:${key}`] = !isOpen(key, initial);
	}

	function openSection(key: string) {
		toggles[`${record.id}:${key}`] = true;
	}
</script>

{#snippet chevron()}
	<svg class="chevron" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true">
		<path
			d="M4 6l4 4 4-4"
			fill="none"
			stroke="currentColor"
			stroke-width="1.75"
			stroke-linecap="round"
			stroke-linejoin="round"
		/>
	</svg>
{/snippet}

<article class="stack" aria-label={analysis.company.name}>
	<section class={['notice', verdict.tone]} aria-label={m.sheet_verdict()}>
		<h2>{verdict.label()}</h2>
		<p>{analysis.verdict.note}</p>
	</section>

	<section class="sheet-section">
		<h2>
			<button
				type="button"
				class="toggle"
				aria-expanded={isOpen('strengths')}
				aria-controls="{uid}-strengths"
				onclick={() => toggle('strengths')}
			>
				{@render chevron()}
				<span>{m.sheet_strengths()}</span>
			</button>
		</h2>
		<div
			id="{uid}-strengths"
			class="body"
			hidden={isOpen('strengths') ? undefined : 'until-found'}
			onbeforematch={() => openSection('strengths')}
		>
			<ul>
				{#each analysis.fit.strengths as { point, evidence }, index (index)}
					<li><strong>{point}</strong><span>{m.sheet_evidence({ evidence })}</span></li>
				{:else}
					<li>{m.sheet_no_strengths()}</li>
				{/each}
			</ul>
		</div>
	</section>

	<section class="sheet-section">
		<h2>
			<button
				type="button"
				class="toggle"
				aria-expanded={isOpen('hurdles')}
				aria-controls="{uid}-hurdles"
				onclick={() => toggle('hurdles')}
			>
				{@render chevron()}
				<span>{m.sheet_hurdles()}</span>
			</button>
		</h2>
		<div
			id="{uid}-hurdles"
			class="body"
			hidden={isOpen('hurdles') ? undefined : 'until-found'}
			onbeforematch={() => openSection('hurdles')}
		>
			<ul>
				{#each analysis.fit.hurdles as { point, detail }, index (index)}
					<li><strong>{point}</strong><span>{detail}</span></li>
				{:else}
					<li>{m.sheet_no_hurdles()}</li>
				{/each}
			</ul>
		</div>
	</section>

	<section class="sheet-section">
		<h2>
			<button
				type="button"
				class="toggle"
				aria-expanded={isOpen('company')}
				aria-controls="{uid}-company"
				onclick={() => toggle('company')}
			>
				{@render chevron()}
				<span>{m.sheet_company()}</span>
			</button>
		</h2>
		<div
			id="{uid}-company"
			class="body group"
			hidden={isOpen('company') ? undefined : 'until-found'}
			onbeforematch={() => openSection('company')}
		>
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
		</div>
	</section>

	<section class="sheet-section">
		<h2>
			<button
				type="button"
				class="toggle"
				aria-expanded={isOpen('job')}
				aria-controls="{uid}-job"
				onclick={() => toggle('job')}
			>
				{@render chevron()}
				<span>{m.sheet_job()}</span>
			</button>
		</h2>
		<div
			id="{uid}-job"
			class="body"
			hidden={isOpen('job') ? undefined : 'until-found'}
			onbeforematch={() => openSection('job')}
		>
			<ul class="plain">
				{#each analysis.role.focus as item, index (index)}<li>{item}</li>{/each}
			</ul>
		</div>
	</section>

	<section class="sheet-section">
		<h2>
			<button
				type="button"
				class="toggle"
				aria-expanded={isOpen('snapshot', false)}
				aria-controls="{uid}-snapshot"
				onclick={() => toggle('snapshot', false)}
			>
				{@render chevron()}
				<span>{m.sheet_snapshot()}</span>
			</button>
		</h2>
		<div
			id="{uid}-snapshot"
			class="body"
			hidden={isOpen('snapshot', false) ? undefined : 'until-found'}
			onbeforematch={() => openSection('snapshot')}
		>
			<p class="snapshot">{record.postingText}</p>
		</div>
	</section>
</article>

<style>
	/* structure: stacked-disclosure-sheets · palette: bordeaux/register · type: Source Serif 4/IBM Plex Sans · signature: framed tinted sections with inline chevron toggles */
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
	.sheet-section {
		background: var(--tint);
		border: 1px solid var(--border);
		border-radius: var(--radius);
	}
	.toggle {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		width: 100%;
		min-height: 2.75rem;
		padding: var(--space-3) var(--space-4);
		border: 0;
		border-radius: var(--radius);
		background: transparent;
		color: var(--text);
		font: inherit;
		text-align: left;
		white-space: normal;
	}
	.toggle:hover:not(:disabled) {
		background: color-mix(in oklch, var(--text) 6%, transparent);
	}
	.toggle:focus-visible {
		outline-offset: -2px;
	}
	.chevron {
		flex-shrink: 0;
		color: var(--text-muted);
		rotate: -90deg;
	}
	.toggle[aria-expanded='true'] .chevron {
		rotate: 0deg;
	}
	@media (prefers-reduced-motion: no-preference) {
		.chevron {
			transition: rotate 0.15s ease;
		}
	}
	.body {
		padding: var(--space-3) var(--space-4) var(--space-4);
		border-top: 1px solid var(--border);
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
		color: var(--text-muted);
		font-size: var(--step-0);
		white-space: pre-wrap;
	}
</style>
