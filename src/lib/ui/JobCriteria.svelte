<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { boardsFor, toSearch } from '../jobs';
	import { jobBoards, type Criteria } from '../schemas';
	import { boardNames, followedCount } from './job-names';
	import LinesField from './LinesField.svelte';

	type Props = {
		criteria: Criteria;
		compare: boolean;
		hasProfile: boolean;
		/** How many companies are followed. */
		companies: number;
		running: boolean;
		/** Why a search cannot start yet. */
		missing?: string;
		/** An open job has the main heading of the page. */
		heading: 'h1' | 'h2';
		onsearch: () => void;
		oncancel: () => void;
		oncompare: () => void;
	};
	let {
		criteria = $bindable(),
		compare = $bindable(),
		hasProfile,
		companies,
		running,
		missing,
		heading,
		onsearch,
		oncancel,
		oncompare
	}: Props = $props();
	const asked = $derived(boardsFor(toSearch(criteria)));
	const notAsked = $derived(
		jobBoards
			.filter((board) => !asked.includes(board))
			.map((board) => boardNames[board])
			.join(', ')
	);
	const RADII = [10, 25, 50, 100, 200];

	function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!missing) onsearch();
	}
</script>

<form class="stack" onsubmit={submit}>
	<div class="group">
		<svelte:element this={heading} tabindex="-1">{m.nav_jobs()}</svelte:element>
		<p class="hint">{m.jobs_intro()}</p>
	</div>
	<div class="group">
		<LinesField label={m.jobs_titles()} bind:lines={criteria.titles} rows={3} />
		<p class="hint">{m.jobs_titles_hint()}</p>
	</div>
	<fieldset class="group">
		<legend>{m.jobs_where()}</legend>
		<label class="check">
			<input type="checkbox" bind:checked={criteria.near} />
			{m.jobs_near()}
		</label>
		{#if criteria.near}
			<div class="place">
				<div class="field">
					<label for="place">{m.jobs_place()}</label>
					<input id="place" type="text" maxlength="100" bind:value={criteria.place} />
				</div>
				<div class="field">
					<label for="radius">{m.jobs_radius()}</label>
					<select id="radius" bind:value={criteria.radius}>
						{#each RADII as km (km)}
							<option value={km}>{m.jobs_radius_value({ km })}</option>
						{/each}
					</select>
				</div>
			</div>
		{/if}
		<label class="check">
			<input type="checkbox" bind:checked={criteria.remoteGermany} />
			{m.jobs_remote_germany()}
		</label>
		<label class="check">
			<input type="checkbox" bind:checked={criteria.remoteEurope} />
			{m.jobs_remote_europe()}
		</label>
		<p class="hint">{m.jobs_remote_hint()}</p>
	</fieldset>
	<fieldset class="stack">
		<legend>{m.jobs_filters()}</legend>
		<div class="field">
			<label for="hours">{m.jobs_hours()}</label>
			<select id="hours" bind:value={criteria.hours}>
				<option value="any">{m.jobs_any()}</option>
				<option value="full">{m.jobs_full()}</option>
				<option value="part">{m.jobs_part()}</option>
			</select>
		</div>
		<div class="field">
			<label for="language">{m.jobs_language()}</label>
			<select id="language" bind:value={criteria.language}>
				<option value="any">{m.jobs_any()}</option>
				<option value="de">{m.jobs_language_de()}</option>
				<option value="en">{m.jobs_language_en()}</option>
			</select>
		</div>
		<div>
			<label class="check">
				<input
					type="checkbox"
					bind:checked={criteria.noAgencies}
					aria-describedby="agencies-hint"
				/>
				{m.jobs_agencies()}
			</label>
			<p class="hint" id="agencies-hint">{m.jobs_agencies_hint()}</p>
		</div>
		<div class="group">
			<LinesField label={m.jobs_excluded()} bind:lines={criteria.excluded} rows={3} />
			<p class="hint">{m.jobs_excluded_hint()}</p>
		</div>
	</fieldset>
	<div>
		<label class="check">
			<input
				type="checkbox"
				bind:checked={() => compare && hasProfile, (value) => (compare = value)}
				onchange={oncompare}
				disabled={!hasProfile}
				aria-describedby="compare-hint"
			/>
			{m.jobs_compare()}
		</label>
		<p class="hint" id="compare-hint">
			{hasProfile ? m.jobs_compare_hint() : m.jobs_compare_no_profile()}
		</p>
		{#if !hasProfile}
			<a class="hint" href={resolve('/profile/[[section=profileSection]]', { section: 'text' })}>
				{m.analyse_no_profile_link()}
			</a>
		{/if}
	</div>
	{#if asked.length}
		<div class="group">
			<p class="plan" id="search-plan">{m.jobs_plan()}</p>
			<ul aria-labelledby="search-plan">
				{#each asked as board (board)}<li>{boardNames[board]}</li>{/each}
				{#if companies}<li>{followedCount(companies)}</li>{/if}
			</ul>
			{#if notAsked}
				<p class="hint">
					{asked.includes('arbeitsagentur')
						? m.jobs_plan_no_remote({ boards: notAsked })
						: m.jobs_plan_no_germany({ boards: notAsked })}
				</p>
			{/if}
		</div>
	{/if}
	<div class="row">
		<!-- Stays enabled during a run, so the keyboard keeps its place. Pressed again, it starts over. -->
		<button class="primary" disabled={!!missing} aria-describedby={missing && 'search-hint'}>
			{m.jobs_search()}
		</button>
		{#if running}<button type="button" onclick={oncancel}>{m.cancel()}</button>{/if}
		{#if missing}<p class="hint" id="search-hint">{missing}</p>{/if}
	</div>
</form>

<style>
	.place {
		display: grid;
		gap: var(--space-3);
		padding-left: var(--space-5);
	}
	legend,
	.plan {
		font-weight: 600;
	}
	ul {
		list-style: none;
	}
	/* The pane is narrow; these are labels of one line in a wide one. */
	.check {
		align-items: start;
	}
	.check input {
		margin-top: 0.35rem;
	}
</style>
