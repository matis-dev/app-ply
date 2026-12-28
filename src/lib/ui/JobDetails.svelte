<script lang="ts">
	import { resolve } from '$app/paths';
	import { analysedOn } from '../analyse';
	import { formatDate, formatDay } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import type { ApplicationRecord, ListedJob } from '../schemas';
	import { fitNames, hoursNames, placeOf, remoteNames, siteOf, sourceOf } from './job-names';
	import SameJobNotice from './SameJobNotice.svelte';

	type Props = {
		job: ListedJob;
		/** The application that this job has already become. */
		earlier?: ApplicationRecord;
		/** Another application that may be for the same job. */
		possible?: ApplicationRecord;
		loading: boolean;
		/** Not the language that was searched for, which only its text shows. */
		otherLanguage: boolean;
		onanalyse: () => void;
		ondismiss: () => void;
		onretry: () => void;
	};
	let { job, earlier, possible, loading, otherLanguage, onanalyse, ondismiss, onretry }: Props =
		$props();
	const board = $derived(sourceOf(job));
	const site = $derived(siteOf(job));
	let textTitle = $state<HTMLElement>();

	/** The button goes away while the text loads, so the focus moves to where the text will be. */
	function retry() {
		textTitle?.focus();
		onretry();
	}
</script>

<div class="group">
	<h1 tabindex="-1">{job.title}</h1>
	<p class="lead">{[job.company, placeOf(job)].filter(Boolean).join(' · ')}</p>
</div>
{#if job.rating}
	{const { label, tone } = $derived(fitNames[job.rating.fit])}
	<div class={['notice', tone]}>
		<strong>{label()}</strong>
		<p>{job.rating.reason}</p>
	</div>
{/if}
{#if otherLanguage}<p class="notice careful">{m.jobs_is_other_language()}</p>{/if}
{#if earlier}
	<p class="notice careful">
		{m.jobs_earlier({ date: formatDate(analysedOn(earlier)) })}
		<a href={resolve('/records/[id]', { id: earlier.id })}>{m.analyse_earlier_link()}</a>
	</p>
{:else if possible}
	<SameJobNotice record={possible} />
{/if}
<div class="group">
	<div class="row">
		<button
			type="button"
			disabled={!job.text}
			aria-describedby={job.text ? undefined : 'analyse-hint'}
			onclick={onanalyse}
		>
			{m.jobs_analyse()}
		</button>
		<button type="button" onclick={ondismiss}>{m.jobs_dismiss()}</button>
	</div>
	{#if !job.text}<p class="hint" id="analyse-hint">{m.jobs_text_wait()}</p>{/if}
</div>
<dl>
	<div>
		<dt>{m.jobs_where()}</dt>
		<dd>
			{remoteNames[job.remote]()}{#if job.distance !== undefined}, {m.jobs_distance({
					km: Math.round(job.distance)
				})}{/if}
		</dd>
	</div>
	<div>
		<dt>{m.jobs_hours()}</dt>
		<dd>{hoursNames[job.hours]()}</dd>
	</div>
	<div>
		<dt>{m.jobs_published()}</dt>
		<dd>{formatDay(job.published)}</dd>
	</div>
	<div>
		<dt>{m.jobs_source()}</dt>
		<dd>
			<a href={job.url} target="_blank" rel="external noreferrer">
				{site ? m.jobs_open_site({ board, site }) : m.jobs_open({ board })}
			</a>
		</dd>
	</div>
</dl>
<section class="group" aria-busy={loading}>
	<h2 tabindex="-1" bind:this={textTitle}>{m.jobs_text()}</h2>
	{#if job.text}
		<p class="text">{job.text}</p>
	{:else if loading}
		<p>{m.jobs_text_loading()}</p>
	{:else}
		<p>{m.jobs_text_missing()}</p>
		<div class="row"><button type="button" onclick={retry}>{m.jobs_text_retry()}</button></div>
	{/if}
</section>

<style>
	dl > div {
		display: grid;
		grid-template-columns: 8rem minmax(0, 1fr);
		gap: var(--space-3);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--border);
	}
	dt {
		color: var(--text-muted);
	}
	h1,
	.text {
		overflow-wrap: anywhere;
	}
	.text {
		max-width: 68ch;
		white-space: pre-line;
	}
</style>
