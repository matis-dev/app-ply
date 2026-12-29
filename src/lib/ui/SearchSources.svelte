<script lang="ts">
	import { boardsFor, DAYS_MAX, isFollowed } from '../jobs';
	import { m } from '#lib/paraglide/messages.js';
	import type { JobList, JobsRequest, ListedJob } from '../schemas';
	import { boardNames, followedCount, sentTo } from './job-names';

	type Props = {
		sent: JobsRequest;
		/** Absent while the search runs. */
		list?: JobList;
		/** The jobs of the list that are shown. */
		jobs?: ListedJob[];
	};
	let { sent, list, jobs = [] }: Props = $props();

	type Answer = { received?: { count: number; more: boolean }; gap: boolean; listed: number };
	function outcome({ received, gap, listed }: Answer) {
		if (!list) return m.jobs_source_asking();
		if (gap && !received) return m.jobs_source_none();
		return [
			received
				? m.jobs_source_received({ received: received.count, listed })
				: m.jobs_source_listed({ listed }),
			gap && m.jobs_source_partial(),
			received?.more && m.jobs_source_more()
		]
			.filter(Boolean)
			.join(' ');
	}

	const boards = $derived(
		boardsFor(sent).map((board) => ({
			name: boardNames[board],
			got: sentTo(board, sent, list?.days ?? DAYS_MAX).join(' · '),
			outcome: outcome({
				received: list?.received?.[board],
				gap: !!list?.missing.includes(board),
				listed: jobs.filter(({ source }) => source === board).length
			})
		}))
	);
	/** All followed companies share one row. The ones without an answer are named above the rows. */
	const companies = $derived.by(() => {
		const count = sent.companies?.length;
		if (!count) return [];
		const missing = list?.followed?.missing.length ?? 0;
		const received = list?.followed?.received;
		return [
			{
				name: followedCount(count),
				got: m.jobs_sent_companies(),
				outcome: outcome({
					received:
						received === undefined || missing === count
							? undefined
							: { count: received, more: false },
					gap: missing > 0,
					listed: jobs.filter(isFollowed).length
				})
			}
		];
	});
</script>

<ul>
	{#each [...boards, ...companies] as row (row.name)}
		<li>
			<strong>{row.name}</strong>
			<span>{row.outcome}</span>
			<span class="hint">{row.got}</span>
		</li>
	{/each}
</ul>

<style>
	/* Also inside a pane that cuts its lists off and lets them scroll. */
	ul {
		max-height: none;
		list-style: none;
	}
	li {
		display: grid;
		gap: var(--space-1);
		padding: var(--space-3) 0;
		border-top: 1px solid var(--border);
		overflow-wrap: anywhere;
	}
	li:first-child {
		border-top: 0;
	}
</style>
