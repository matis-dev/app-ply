<script lang="ts">
	import { onDestroy, tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import type { PageProps } from './$types';
	import { post } from '#lib/api.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import {
		arrange,
		inOtherLanguage,
		knownAs,
		nextToCompare,
		postingText,
		toMatch,
		toSearch,
		withoutRatings,
		withRatings,
		withTexts
	} from '#lib/jobs.ts';
	import { m } from '#lib/paraglide/messages.js';
	import {
		criteriaSchema,
		fits,
		foundSchema,
		jobTextsSchema,
		matchReply,
		POSTING_MAX,
		TITLES_MAX,
		type Company,
		type Criteria,
		type JobList as List,
		type JobsRequest,
		type ListedJob
	} from '#lib/schemas.ts';
	import {
		getCompanies,
		getDraft,
		getKnownJobs,
		saveCompareJobs,
		saveDismissedJobs,
		saveDraft,
		saveJobCriteria,
		saveJobList
	} from '#lib/storage/db.ts';
	import Companies from '#lib/ui/Companies.svelte';
	import { gapsIn } from '#lib/ui/job-names.ts';
	import JobCriteria from '#lib/ui/JobCriteria.svelte';
	import JobDetails from '#lib/ui/JobDetails.svelte';
	import JobList from '#lib/ui/JobList.svelte';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import Problem from '#lib/ui/Problem.svelte';
	import SearchSources from '#lib/ui/SearchSources.svelte';
	import Suggestions from '#lib/ui/Suggestions.svelte';

	let { data, params }: PageProps = $props();
	const { profile, details } = $derived(data);

	/** The first search starts from the CV. The owner sees and can change it before it is sent. */
	function suggested(): Criteria {
		const { title = '', contact } = details?.facts ?? {};
		const place = contact?.city ?? '';
		return {
			titles: title ? [title] : [],
			near: true,
			place: place.slice(0, 100),
			radius: 25,
			remoteGermany: false,
			remoteEurope: false,
			excluded: [],
			hours: 'any',
			noAgencies: false,
			language: 'any'
		};
	}
	// svelte-ignore state_referenced_locally
	let criteria = $state<Criteria>(data.criteria ?? suggested());
	// svelte-ignore state_referenced_locally
	let compare = $state(data.compare);
	// svelte-ignore state_referenced_locally
	let list = $state.raw<List | undefined>(data.list);
	// svelte-ignore state_referenced_locally
	let dismissed = $state.raw<string[]>(data.dismissed);
	// svelte-ignore state_referenced_locally
	let known = $state.raw(data.known);
	// svelte-ignore state_referenced_locally
	let companies = $state.raw<Company[]>(data.companies);
	let lastDismissed = $state.raw<ListedJob>();
	let controller = $state<AbortController>();
	let phase = $state('');
	/** What the running search sent, until its answer is here. */
	let asking = $state.raw<JobsRequest>();
	let problem = $state<ErrorCode>();
	/** Jobs that could not be compared since the page was opened. */
	let tried = $state.raw<ReadonlySet<string>>(new Set());
	let loadingText = $state<string>();
	let listTitle = $state<HTMLElement>();
	let dialog = $state<HTMLDialogElement>();
	type CompaniesHandle = { focusSuggest: () => boolean };
	type SuggestionsHandle = {
		start: (field: string) => Promise<void>;
		cancel: () => void;
		close: () => void;
	};
	let companiesBox = $state<CompaniesHandle>();
	let suggestionsBox = $state<SuggestionsHandle>();
	let suggesting = $state(false);

	async function closeSuggestions() {
		await tick();
		if (!companiesBox?.focusSuggest()) listTitle?.focus();
	}

	const filled = (lines: string[]) => lines.map((line) => line.trim()).filter(Boolean);
	const cleaned = $derived({
		...$state.snapshot(criteria),
		titles: filled(criteria.titles),
		excluded: filled(criteria.excluded)
	});
	const missing = $derived.by(() => {
		const { titles, near, place, remoteGermany, remoteEurope } = cleaned;
		if (!titles.length) return m.jobs_need_title();
		if (titles.length > TITLES_MAX) return m.jobs_need_fewer();
		if (!near && !remoteGermany && !remoteEurope) return m.jobs_need_where();
		if (near && !place.trim()) return m.jobs_need_place();
		return criteriaSchema.safeParse(cleaned).success ? undefined : m.jobs_need_shorter();
	});

	const kept = $derived(list?.jobs.filter(({ id }) => !dismissed.includes(id)) ?? []);
	const suitable = $derived(kept.filter((job) => !inOtherLanguage(job, list?.language ?? 'any')));
	/** The open job stays, also when its text, loaded only now, turns out to be in another language. */
	const visible = $derived(kept.filter((job) => job.id === params.job || suitable.includes(job)));
	/** As the list shows them: by fit, and the ones that were not compared last. */
	const inOrder = $derived([
		...fits.flatMap((fit) => visible.filter(({ rating }) => rating?.fit === fit)),
		...visible.filter(({ rating }) => !rating)
	]);
	const open = $derived(visible.find(({ id }) => id === params.job));
	const match = $derived(open ? knownAs(open, known) : undefined);
	const outdated = $derived(
		!!profile && !!list?.comparedWith && list.comparedWith !== profile.updatedAt
	);
	const next = $derived(nextToCompare(suitable, tried, known.byLink));

	async function refreshKnown() {
		const [latestKnown, latestCompanies] = await Promise.all([
			getKnownJobs().catch(() => undefined),
			getCompanies().catch(() => undefined)
		]);
		if (latestKnown) known = latestKnown;
		if (latestCompanies) companies = latestCompanies;
	}

	/** Shows a change to the newest list at once, also when it cannot be saved. */
	async function change(changed: List) {
		list = changed;
		try {
			await saveJobList(changed);
		} catch {
			problem = 'storage';
		}
	}

	function start() {
		controller?.abort();
		problem = undefined;
		asking = undefined;
		return (controller = new AbortController());
	}
	function announce(text: string) {
		phase = text;
		notify(text);
	}
	/** A button that had the focus may be gone now. */
	async function finish(code?: ErrorCode) {
		controller = undefined;
		phase = '';
		if (code) problem = code;
		await tick();
		if (!code && document.activeElement === document.body) listTitle?.focus();
	}

	async function search() {
		const run = start();
		const wanted = cleaned;
		announce(m.jobs_searching());
		let latestCompanies: Company[];
		try {
			await saveJobCriteria(wanted);
			latestCompanies = await getCompanies();
		} catch {
			await finish('storage');
			return;
		}
		if (controller !== run) return;
		companies = latestCompanies;
		const request = toSearch(wanted, latestCompanies);
		asking = request;
		const reply = await post('jobs', request, foundSchema, run.signal);
		if (controller !== run) return;
		asking = undefined;
		if (!reply.ok) {
			await finish(reply.code);
			return;
		}
		const before = outdated && list ? withoutRatings(list.jobs) : list?.jobs;
		const jobs = arrange(reply.data.jobs, wanted, before);
		tried = new Set();
		lastDismissed = undefined;
		await change({
			...reply.data,
			jobs,
			searchedAt: new Date().toISOString(),
			sent: request,
			language: wanted.language,
			...(jobs.some(({ rating }) => rating) && { comparedWith: profile?.updatedAt })
		});
		if (controller !== run) return;
		const summary = [m.jobs_found({ count: visible.length }), ...gapsIn(reply.data)].join(' ');
		if (compare && profile && next.length) await compareNext(run, summary);
		else {
			notify(summary);
			await finish();
		}
	}

	/** Loads the texts that are missing, then has the AI rate up to 25 jobs. */
	async function compareNext(run: AbortController, before = '') {
		if (!profile || !data.settings || !list) return;
		const ids = next.map(({ id }) => id);
		const withoutText = next.filter(({ text }) => !text).map(({ id }) => id);
		if (withoutText.length) {
			announce([before, m.jobs_loading_texts()].filter(Boolean).join(' '));
			const texts = await post('jobTexts', { ids: withoutText }, jobTextsSchema, run.signal);
			if (controller !== run) return;
			if (!texts.ok) {
				await finish(texts.code);
				return;
			}
			await change({ ...list, jobs: withTexts(list.jobs, texts.data) });
			if (controller !== run) return;
		}
		// By now some may have been dismissed, or turned out to be in another language.
		const batch = suitable.filter(({ id }) => ids.includes(id));
		const jobs = toMatch(batch);
		if (jobs.length) {
			announce([withoutText.length ? '' : before, m.jobs_comparing()].filter(Boolean).join(' '));
			const { settings } = data;
			const reply = await post(
				'match',
				{ settings, profile: profile.markdown, jobs },
				matchReply,
				run.signal
			);
			if (controller !== run) return;
			if (!reply.ok) {
				await finish(reply.code);
				return;
			}
			await change({
				...list,
				jobs: withRatings(list.jobs, batch, reply.data.ratings),
				comparedWith: profile.updatedAt
			});
			if (controller !== run) return;
		}
		const left = suitable.filter(({ id, rating }) => ids.includes(id) && !rating);
		tried = new Set([...tried, ...left.map(({ id }) => id)]);
		if (!batch.length) notify(m.jobs_none_compared());
		else notify(left.length ? m.jobs_not_all_compared() : m.jobs_compared());
		await finish();
	}

	async function compareAgain() {
		if (!list) return;
		const run = start();
		tried = new Set();
		await change({ ...list, jobs: withoutRatings(list.jobs), comparedWith: undefined });
		if (controller === run) await compareNext(run);
	}

	async function keepCompare() {
		try {
			await saveCompareJobs(compare);
		} catch {
			problem = 'storage';
		}
	}

	async function keepDismissed(ids: string[]) {
		dismissed = ids;
		try {
			await saveDismissedJobs(ids);
		} catch {
			problem = 'storage';
		}
	}
	async function dismiss(job: ListedJob) {
		const place = inOrder.findIndex(({ id }) => id === job.id);
		const neighbour = inOrder[place + 1] ?? inOrder[place - 1];
		await keepDismissed([...dismissed, job.id]);
		lastDismissed = job;
		await goto(resolve('/jobs/[[job]]', { job: neighbour?.id }), { reset: false });
		notify(m.jobs_dismissed({ title: job.title }));
	}
	async function undo({ id }: ListedJob) {
		await keepDismissed(dismissed.filter((other) => other !== id));
		lastDismissed = undefined;
		await goto(resolve('/jobs/[[job]]', { job: id }), { reset: false });
	}

	async function retryText(id: string) {
		problem = undefined;
		const reply = await loadText(id);
		if (reply.ok && id === openId)
			notify(reply.data.length ? m.jobs_text_loaded() : m.jobs_text_missing());
	}
	async function loadText(id: string) {
		loadingText = id;
		const reply = await post('jobTexts', { ids: [id] }, jobTextsSchema, leaving.signal);
		if (loadingText === id) loadingText = undefined;
		// Leaving a job out of the reply is how the helper says that there is no text.
		if (reply.ok && reply.data.length && list)
			await change({ ...list, jobs: withTexts(list.jobs, reply.data) });
		else if (!reply.ok && reply.code !== 'cancelled') problem = reply.code;
		return reply;
	}
	const openId = $derived(open?.id);
	$effect(() => {
		const id = openId;
		untrack(() => {
			if (id && open && !open.text) void loadText(id);
		});
	});

	async function analyse(job: ListedJob, replace = false) {
		dialog?.close();
		const text = postingText(job).slice(0, POSTING_MAX);
		try {
			const draft = await getDraft();
			const unfinished = !!draft && !!(draft.text.trim() || draft.url) && draft.text !== text;
			if (unfinished && !replace) {
				dialog?.showModal();
				return;
			}
			await saveDraft({ url: job.url, text, running: false });
		} catch {
			problem = 'storage';
			return;
		}
		await goto(resolve('/'));
	}

	const leaving = new AbortController();
	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
		leaving.abort();
	});
</script>

<svelte:document
	onvisibilitychange={() => {
		if (document.visibilityState === 'visible') void refreshKnown();
	}}
/>
<svelte:window onfocus={refreshKnown} />
<svelte:head><title>{open?.title ?? m.nav_jobs()} · {m.app_name()}</title></svelte:head>

<div class="panes three jobs">
	<div class="pane tinted stack">
		<JobCriteria
			bind:criteria
			bind:compare
			hasProfile={!!profile}
			companies={companies.length}
			running={!!controller}
			{missing}
			heading={params.job ? 'h2' : 'h1'}
			onsearch={search}
			oncancel={() => controller?.abort()}
			oncompare={keepCompare}
		/>
		<Companies
			bind:this={companiesBox}
			bind:companies
			{suggesting}
			onsuggest={(field: string) => void suggestionsBox?.start(field)}
			oncancelSuggest={() => suggestionsBox?.cancel()}
		/>
	</div>

	<section
		class={['pane list stack', { wide: !params.job }]}
		aria-labelledby="list-title"
		aria-busy={!!controller}
	>
		<Suggestions
			bind:this={suggestionsBox}
			settings={data.settings}
			bind:companies
			bind:running={suggesting}
			onclose={closeSuggestions}
		/>
		<h2 id="list-title" tabindex="-1" bind:this={listTitle}>
			{list || controller ? m.jobs_list() : m.jobs_first_title()}
		</h2>
		{#if problem}<Problem code={problem} />{/if}
		{#if controller}
			<div class="group">
				<div class="progress"></div>
				<p>{phase}</p>
				{#if asking}<SearchSources sent={asking} />{/if}
			</div>
		{/if}
		{#if lastDismissed}
			{const job = $derived(lastDismissed)}
			<div class="row">
				<p>{m.jobs_dismissed({ title: job.title })}</p>
				<button type="button" onclick={() => undo(job)}>{m.jobs_undo()}</button>
			</div>
		{/if}
		{#if list}
			{#if outdated && !controller}
				<div class="notice careful row">
					<p>{m.jobs_old_ratings()}</p>
					<button type="button" onclick={compareAgain}>{m.jobs_compare_again()}</button>
				</div>
			{/if}
			<JobList
				{list}
				jobs={visible}
				{known}
				otherLanguage={kept.length - visible.length}
				openId={params.job}
			/>
			{#if profile && next.length && !outdated && !controller}
				<div class="row">
					<button type="button" onclick={() => compareNext(start())}>
						{m.jobs_compare_next({ count: next.length })}
					</button>
				</div>
			{/if}
		{:else if !controller}
			<p>{m.jobs_first_boards()}</p>
			<p>{m.jobs_first_compare()}</p>
			<p>{m.jobs_first_next()}</p>
		{/if}
	</section>

	{#if open}
		{const job = $derived(open)}
		<article class="pane details stack">
			<JobDetails
				{job}
				earlier={match?.certain}
				possible={match?.possible}
				loading={loadingText === job.id}
				otherLanguage={!suitable.includes(job)}
				onanalyse={() => analyse(job)}
				ondismiss={() => dismiss(job)}
				onretry={() => retryText(job.id)}
			/>
		</article>
		<dialog bind:this={dialog} aria-labelledby="replace-title">
			<div class="stack">
				<h2 id="replace-title">{m.jobs_replace_title()}</h2>
				<p>{m.jobs_replace_text()}</p>
				<div class="row">
					<button type="button" onclick={() => dialog?.close()}>{m.jobs_replace_keep()}</button>
					<button type="button" onclick={() => analyse(job, true)}>{m.jobs_replace()}</button>
				</div>
			</div>
		</dialog>
	{:else if params.job}
		<div class="pane details stack">
			<h1 tabindex="-1">{m.jobs_gone()}</h1>
			<p>{m.jobs_gone_text()}</p>
		</div>
	{/if}
</div>

<style>
	@media (min-width: 69rem) {
		.panes.three.jobs {
			grid-template-columns: 17rem minmax(0, 1fr) minmax(0, 1.1fr);
		}
		/* The list can be long. The open job stays beside it. */
		.jobs > .details {
			position: sticky;
			top: 0;
			align-self: start;
			max-height: 100vh;
			overflow-y: auto;
			border-left: 0;
		}
		/* The details can be shorter than the page, and the line runs all the way down. */
		.jobs > .list:not(.wide) {
			border-right: 1px solid var(--border);
		}
	}
</style>
