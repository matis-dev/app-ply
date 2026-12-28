<script lang="ts">
	import { resolve } from '$app/paths';
	import { formatDate, formatDay } from '../format';
	import { DAYS_MAX, knownAs, type KnownJobs } from '../jobs';
	import { m } from '#lib/paraglide/messages.js';
	import { fits, JOBS_MAX, type JobList, type ListedJob } from '../schemas';
	import { boardNames, fitNames, placeOf, remoteNames, sourceOf } from './job-names';

	type Props = {
		list: JobList;
		/** The jobs of the list that are shown, in its order. */
		jobs: ListedJob[];
		known: KnownJobs;
		otherLanguage: number;
		openId?: string;
	};
	let { list, jobs, known, otherLanguage, openId }: Props = $props();

	const compared = $derived(jobs.some(({ rating }) => rating));
	const groups = $derived(
		[
			...fits.map((fit) => ({
				name: fitNames[fit].label(),
				jobs: jobs.filter(({ rating }) => rating?.fit === fit)
			})),
			{ name: m.jobs_not_compared(), jobs: jobs.filter(({ rating }) => !rating) }
		].filter((group) => group.jobs.length)
	);
	const facts = (job: ListedJob) =>
		[
			job.isNew && m.jobs_new(),
			remoteNames[job.remote](),
			job.distance !== undefined && m.jobs_distance({ km: Math.round(job.distance) }),
			formatDay(job.published),
			sourceOf(job)
		]
			.filter(Boolean)
			.join(' · ');
</script>

<div class="group">
	<p class="hint">
		{m.jobs_found({ count: jobs.length })}
		{#if list.place}{m.jobs_around({ place: list.place })}{/if}
		{m.jobs_searched({ date: formatDate(list.searchedAt) })}
		{#if list.followed?.leftOut}
			{m.jobs_followed_left_out({ count: list.followed.leftOut })}
		{/if}
		{#if otherLanguage}{m.jobs_other_language({ count: otherLanguage })}{/if}
	</p>
</div>
{#if list.place === null}<p class="notice careful">{m.jobs_place_unknown()}</p>{/if}
{#if list.missing.length}
	<p class="notice careful">
		{m.jobs_missing({ boards: list.missing.map((source) => boardNames[source]).join(', ') })}
	</p>
{/if}
{#if list.followed?.missing.length}
	<p class="notice careful">
		{m.jobs_companies_missing({ companies: list.followed.missing.join(', ') })}
	</p>
{/if}
{#if list.days < DAYS_MAX}<p class="notice careful">{m.jobs_days({ days: list.days })}</p>{/if}
{#if list.jobs.length === JOBS_MAX}
	<p class="notice careful">{m.jobs_limit({ count: JOBS_MAX })}</p>
{/if}
{#if !jobs.length}<p>{list.jobs.length ? m.jobs_none_left() : m.jobs_none()}</p>{/if}
{#each groups as group (group.name)}
	{#if compared}<h3>{group.name}</h3>{/if}
	<ul aria-label={compared ? group.name : m.jobs_list()}>
		{#each group.jobs as job (job.id)}
			{const match = $derived(knownAs(job, known))}
			<li>
				<a
					href={resolve('/jobs/[[job]]', { job: job.id })}
					aria-current={openId === job.id ? 'page' : undefined}
					data-sveltekit-reset="false"
				>
					<strong>{job.title}</strong>
					<span>{[job.company, placeOf(job)].filter(Boolean).join(' · ')}</span>
					{#if match?.certain}
						<span class="known">
							{match.certain.appliedAt
								? m.status_applied({ date: formatDay(match.certain.appliedAt) })
								: m.jobs_known()}
						</span>
					{:else if match?.possible}
						<span>{m.jobs_maybe_known()}</span>
					{/if}
					{#if job.rating}<span>{job.rating.reason}</span>{/if}
					<span class="hint">{facts(job)}</span>
				</a>
			</li>
		{/each}
	</ul>
{/each}

<style>
	strong {
		font: 600 1.0625rem / 1.3 var(--font-display);
	}
	.known {
		font-weight: 600;
	}
	li + li {
		border-top: 1px solid var(--border);
	}
	/* This list stands on the sheet itself, where the shared mark for the open entry does not show. */
	:global(.list) li a[aria-current] {
		background: var(--tint);
	}
	/* Jobs take more lines than other entries, so the last one is cut and shows there are more. */
	@media (max-width: 50rem) {
		:global(.list) ul {
			max-height: 24rem;
		}
	}
</style>
