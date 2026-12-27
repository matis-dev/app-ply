<script lang="ts">
	import { formatDay, today } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import { outcomeTypes, type Outcome, type OutcomeType } from '../schemas';
	import { outcomeNames } from './outcome-names';

	type Props = {
		outcomes: Outcome[];
		onadd: (entry: Outcome) => Promise<boolean>;
		onremove: (entry: Outcome) => Promise<boolean>;
	};
	let { outcomes, onadd, onremove }: Props = $props();
	let heading = $state<HTMLElement>();
	let type = $state<OutcomeType | ''>('');
	let date = $state(today());

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!type || !date) return;
		if (!(await onadd({ type, date }))) return;
		type = '';
		date = today();
		heading?.focus();
	}

	async function remove(entry: Outcome) {
		if (await onremove(entry)) heading?.focus();
	}
</script>

<section class="group">
	<h2 tabindex="-1" bind:this={heading}>{m.outcome_title()}</h2>
	{#if outcomes.length}
		<ul>
			{#each outcomes.toReversed() as entry, index (`${entry.type}:${entry.date}`)}
				{const label = $derived(
					m.outcome_dated({ outcome: outcomeNames[entry.type](), date: formatDay(entry.date) })
				)}
				<li>
					{#if index === 0}
						<strong>{label}</strong>
					{:else}
						<span>{label}</span>
					{/if}
					<button type="button" onclick={() => void remove(entry)}>
						{m.outcome_remove()} <span class="visually-hidden">{label}</span>
					</button>
				</li>
			{/each}
		</ul>
	{:else}
		<p>{m.outcome_waiting()}</p>
	{/if}
	<form class="group" onsubmit={submit}>
		<div class="field">
			<label for="outcome-type">{m.outcome_type()}</label>
			<select id="outcome-type" required bind:value={type}>
				<option value="">{m.outcome_choose()}</option>
				{#each outcomeTypes as option (option)}
					<option value={option}>{outcomeNames[option]()}</option>
				{/each}
			</select>
		</div>
		<div class="field">
			<label for="outcome-date">{m.outcome_date()}</label>
			<input
				id="outcome-date"
				type="date"
				required
				max={type === 'interview' ? undefined : today()}
				bind:value={date}
				aria-describedby="outcome-hint"
			/>
			<p class="hint" id="outcome-hint">{m.outcome_hint()}</p>
		</div>
		<div class="row">
			<button type="submit">{m.outcome_save()}</button>
		</div>
	</form>
</section>

<style>
	ul {
		list-style: none;
		border-bottom: 1px solid var(--border);
	}
	li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-3);
		justify-content: space-between;
		align-items: center;
		padding: var(--space-3) 0;
		border-top: 1px solid var(--border);
	}
	form {
		gap: var(--space-4);
		margin-top: var(--space-2);
	}
	strong {
		font-weight: 600;
	}
	button {
		position: relative; /* Keeps its hidden words inside it. */
	}
</style>
