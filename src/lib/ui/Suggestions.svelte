<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { post } from '../api';
	import type { ErrorCode } from '../errors';
	import { siteOf } from '../format';
	import { companyPage, notFollowed } from '../jobs';
	import { m } from '#lib/paraglide/messages.js';
	import {
		COMPANIES_MAX,
		followKey,
		suggestionsSchema,
		type Company,
		type Settings,
		type SuggestedStartup,
		type Suggestions
	} from '../schemas';
	import { followCompany, getCompanies } from '../storage/db';
	import { openCount } from './job-names';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	type Props = {
		settings?: Settings;
		companies: Company[];
		running?: boolean;
		onclose: () => void;
	};
	let { settings, companies = $bindable(), running = $bindable(false), onclose }: Props = $props();

	let open = $state(false);
	let result = $state.raw<Suggestions>();
	let selected = $state.raw<string[]>([]);
	let problem = $state<ErrorCode>();
	let problemKey = $state(0);
	let cancelled = $state(false);
	let followedNote = $state('');
	let skippedNote = $state('');
	let heading = $state<HTMLElement>();
	let controller: AbortController | undefined;
	let active = true;

	type StartupWithList = SuggestedStartup & { list: NonNullable<SuggestedStartup['list']> };

	const visible = $derived(result ? notFollowed(result.startups, companies) : []);
	const selectable = $derived(
		visible.filter((startup): startup is StartupWithList => Boolean(startup.list))
	);
	const checked = $derived(
		selectable.filter((startup) => selected.includes(followKey(startup.list)))
	);
	const remainingSlots = $derived(Math.max(0, COMPANIES_MAX - companies.length));
	const followDisabledReason = $derived.by(() => {
		if (remainingSlots === 0) return m.companies_limit({ count: COMPANIES_MAX });
		if (!checked.length) return m.suggestions_tick_first();
		if (checked.length > remainingSlots) return m.suggestions_too_many({ count: remainingSlots });
		return undefined;
	});
	const followLabel = $derived(
		checked.length === 1
			? m.suggestions_follow_one()
			: checked.length > 1
				? m.suggestions_follow_many({ count: checked.length })
				: m.companies_follow()
	);

	function failWith(code: ErrorCode) {
		problem = code;
		problemKey++;
	}

	function toggle(key: string) {
		selected = selected.includes(key)
			? selected.filter((item) => item !== key)
			: [...selected, key];
	}

	async function settleCancelled() {
		controller = undefined;
		running = false;
		cancelled = true;
		notify(m.suggestions_cancelled());
		await tick();
		if (document.activeElement === document.body) heading?.focus();
	}

	export async function start(field: string) {
		if (!settings) return;
		controller?.abort();
		const run = (controller = new AbortController());
		open = true;
		running = true;
		problem = undefined;
		cancelled = false;
		followedNote = '';
		skippedNote = '';
		notify(m.suggestions_running());

		let latestCompanies: Company[];
		try {
			latestCompanies = await getCompanies();
		} catch {
			if (!active || controller !== run) return;
			controller = undefined;
			running = false;
			failWith('storage');
			return;
		}
		if (!active || controller !== run) return;
		if (run.signal.aborted) {
			await settleCancelled();
			return;
		}
		companies = latestCompanies;

		const reply = await post(
			'suggest',
			{
				settings,
				field: field.trim(),
				followed: latestCompanies.map(({ name }) => name)
			},
			suggestionsSchema,
			run.signal
		);
		if (!active || controller !== run) return;
		if (!reply.ok) {
			if (reply.code === 'cancelled') {
				await settleCancelled();
				return;
			}
			controller = undefined;
			running = false;
			failWith(reply.code);
			return;
		}
		controller = undefined;
		running = false;
		result = reply.data;
		selected = [];
		const shown = notFollowed(reply.data.startups, companies);
		if (!shown.length) notify(m.suggestions_none());
		else {
			notify(
				shown.length === 1
					? m.suggestions_found_one()
					: m.suggestions_found({ count: shown.length })
			);
		}
		await tick();
		if (document.activeElement === document.body) heading?.focus();
	}

	export function cancel() {
		controller?.abort();
	}

	export function close() {
		controller?.abort();
		controller = undefined;
		running = false;
		open = false;
		result = undefined;
		selected = [];
		problem = undefined;
		cancelled = false;
		followedNote = '';
		skippedNote = '';
		onclose();
	}

	async function followSelected(event: SubmitEvent) {
		event.preventDefault();
		if (followDisabledReason) return;
		problem = undefined;
		followedNote = '';
		skippedNote = '';
		const targets = checked.map(({ name, list }) => ({
			system: list.system,
			slug: list.slug,
			name
		}));
		const added: string[] = [];
		const skipped: string[] = [];
		let latest = companies;
		try {
			for (const target of targets) {
				latest = await followCompany(target);
				if (!active) return;
				const key = followKey(target);
				if (latest.some((company) => followKey(company) === key)) added.push(target.name);
				else skipped.push(target.name);
			}
			companies = latest;
			selected = [];
			const notes: string[] = [];
			if (added.length) {
				followedNote = m.suggestions_followed({ names: added.join(', ') });
				notes.push(followedNote);
			}
			if (skipped.length) {
				skippedNote = m.suggestions_not_followed({
					names: skipped.join(', '),
					count: COMPANIES_MAX
				});
				notes.push(skippedNote);
			}
			if (notes.length) notify(notes.join(' '));
			await tick();
			heading?.focus();
		} catch {
			if (!active) return;
			const stored = await getCompanies().catch(() => undefined);
			if (stored) companies = stored;
			failWith('storage');
		}
	}

	onDestroy(() => {
		active = false;
		controller?.abort();
		controller = undefined;
	});
</script>

{#if open}
	<section class="suggestions stack" aria-labelledby="suggestions-title" aria-busy={running}>
		<div class="header row">
			<h2 id="suggestions-title" tabindex="-1" bind:this={heading}>{m.suggestions_title()}</h2>
			<button type="button" onclick={close}>
				{m.suggestions_close()}
				<span class="visually-hidden">{m.suggestions_close_sr()}</span>
			</button>
		</div>

		{#if running}
			<div class="group">
				<div class="progress"></div>
				<p class="hint">{m.suggestions_running()}</p>
			</div>
		{/if}

		{#if problem}
			{#key problemKey}<Problem code={problem} />{/key}
		{/if}

		{#if cancelled}
			<p class="notice careful">{m.suggestions_cancelled()}</p>
		{/if}

		{#if followedNote}
			<p class="notice good">{followedNote}</p>
		{/if}

		{#if skippedNote}
			<p class="notice careful">{skippedNote}</p>
		{/if}

		{#if result}
			<p class="hint">{m.suggestions_note()}</p>
			{#if !result.complete}
				<p class="notice careful">{m.suggestions_incomplete()}</p>
			{/if}
			{#if !visible.length}
				<p>{m.suggestions_none()}</p>
			{:else}
				<form class="stack" onsubmit={followSelected}>
					<ul class="items">
						{#each visible as startup, index (startup.list ? followKey(startup.list) : `${startup.name}-${index}`)}
							{const aboutId = $derived(`suggestion-about-${index}`)}
							{const jobsId = $derived(`suggestion-jobs-${index}`)}
							<li class="item group">
								{#if startup.list}
									{const key = $derived(followKey(startup.list))}
									<label class="check name">
										<input
											type="checkbox"
											checked={selected.includes(key)}
											onchange={() => toggle(key)}
											aria-describedby={`${aboutId} ${jobsId}`}
										/>
										<span>{startup.name}</span>
									</label>
								{:else}
									<p class="name">{startup.name}</p>
								{/if}
								<p id={aboutId}>{startup.about}</p>
								{#if startup.list}
									<p class="hint" id={jobsId}>{openCount(startup.list.open)}</p>
									{#if startup.list.titles.length}
										<ul class="titles">
											{#each startup.list.titles as title, titleIndex (titleIndex)}
												<li>{title}</li>
											{/each}
										</ul>
									{/if}
								{:else}
									<p class="hint">{m.suggestions_no_list()}</p>
								{/if}
								<div class="links row">
									{#if startup.list}
										<a href={companyPage(startup.list)} target="_blank" rel="external noreferrer">
											{m.suggestions_open_jobs()}
											<span class="visually-hidden">{startup.name}</span>
										</a>
									{/if}
									<a href={startup.url} target="_blank" rel="external noreferrer">
										{m.suggestions_source({ site: siteOf(startup.url) })}
									</a>
									{#if startup.website}
										<a href={startup.website} target="_blank" rel="external noreferrer">
											{m.suggestions_website({ site: siteOf(startup.website) })}
										</a>
									{/if}
								</div>
							</li>
						{/each}
					</ul>

					{#if selectable.length}
						<div class="row">
							<button
								type="submit"
								disabled={!!followDisabledReason}
								aria-describedby={followDisabledReason ? 'suggestions-follow-hint' : undefined}
							>
								{followLabel}
							</button>
							{#if followDisabledReason}
								<p class="hint" id="suggestions-follow-hint">{followDisabledReason}</p>
							{/if}
						</div>
					{/if}
				</form>
			{/if}
		{/if}
	</section>
{/if}

<style>
	.suggestions {
		padding-bottom: var(--space-5);
		border-bottom: 1px solid var(--border);
	}
	.header {
		justify-content: space-between;
	}
	.suggestions ul {
		max-height: none;
		overflow: visible;
	}
	.items {
		list-style: none;
		border-bottom: 1px solid var(--border);
	}
	.item {
		padding: var(--space-4) 0;
		border-top: 1px solid var(--border);
	}
	.item p {
		overflow-wrap: anywhere;
	}
	.name {
		font-weight: 600;
		overflow-wrap: anywhere;
	}
	.titles {
		display: grid;
		gap: var(--space-1);
		padding-left: var(--space-4);
		list-style: disc;
		font-size: var(--step-0);
		overflow-wrap: anywhere;
	}
	.suggestions li a {
		display: inline;
		min-height: auto;
		padding: 0;
		color: var(--action);
		text-decoration: underline;
		overflow-wrap: anywhere;
	}
	.suggestions li a:hover {
		background: transparent;
	}
	.links {
		font-size: var(--step-0);
	}
</style>
