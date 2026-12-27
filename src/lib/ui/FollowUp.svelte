<script lang="ts">
	import { inDays } from '../follow-up';
	import { formatDay, today } from '../format';
	import { m } from '#lib/paraglide/messages.js';

	type Props = {
		day?: string;
		due: boolean;
		onsave: (day: string | null) => Promise<boolean>;
	};
	let { day, due, onsave }: Props = $props();
	let value = $derived(day ?? '');

	async function followedUp() {
		const next = inDays(today());
		if (await onsave(next)) value = next;
	}

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		const next = value || null;
		if (await onsave(next)) value = next ?? '';
	}
</script>

<section class="group">
	<h2>{m.follow_title()}</h2>
	<p>
		{#if !day}
			{m.follow_none()}
		{:else if due}
			{m.follow_due({ date: formatDay(day) })}
		{:else}
			{m.follow_day({ date: formatDay(day) })}
		{/if}
	</p>
	<div class="row">
		<button type="button" class={{ primary: due }} onclick={followedUp}>{m.follow_done()}</button>
	</div>
	<form class="group" onsubmit={submit}>
		<div class="field">
			<label for="follow-up-date">{m.follow_date()}</label>
			<input
				id="follow-up-date"
				type="date"
				max="9999-12-31"
				bind:value
				aria-describedby="follow-up-hint"
			/>
			<p class="hint" id="follow-up-hint">{m.follow_hint()}</p>
		</div>
		<div class="row">
			<button type="submit">{m.follow_save()}</button>
		</div>
	</form>
</section>

<style>
	form {
		gap: var(--space-4);
		margin-top: var(--space-2);
	}
</style>
