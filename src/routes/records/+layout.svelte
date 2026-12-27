<script lang="ts">
	import { tick } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import { analysedOn } from '#lib/analyse.ts';
	import { followUp } from '#lib/follow-up.ts';
	import { formatDate, formatDay, today } from '#lib/format.ts';
	import { documentsReady } from '#lib/next-step.ts';
	import { currentOutcome } from '#lib/outcomes.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { closingDay } from '#lib/posting-facts.ts';
	import type { ApplicationRecord } from '#lib/schemas.ts';
	import { outcomeNames } from '#lib/ui/outcome-names.ts';

	let { data, children }: LayoutProps = $props();
	let list = $state<HTMLUListElement>();

	$effect.pre(() => {
		// Moving a focused link in the DOM drops its focus in Chromium; restore it if nothing else took it.
		void data.records.map(({ id }) => id);
		const focused = document.activeElement;
		if (!(focused instanceof HTMLElement) || !list?.contains(focused)) return;
		void tick().then(() => {
			if (document.activeElement === document.body && list?.contains(focused)) focused.focus();
		});
	});

	let seenDay = today();
	$effect(() => {
		const onReturn = () => {
			if (document.visibilityState !== 'visible') return;
			const current = today();
			if (current === seenDay) return;
			seenDay = current;
			void invalidate('app-ply:records');
		};
		document.addEventListener('visibilitychange', onReturn);
		// A tab that was never hidden, for example behind another window, only gets the focus back.
		window.addEventListener('focus', onReturn);
		return () => {
			document.removeEventListener('visibilitychange', onReturn);
			window.removeEventListener('focus', onReturn);
		};
	});

	const ready = { letter: m.state_letter, cv: m.state_cv, both: m.state_both };
	// The list is narrow: without this, a line can end in the middle of the date.
	const keepTogether = (day: string) => formatDay(day).replaceAll(' ', '\u00a0');

	function status(record: ApplicationRecord, due: boolean) {
		if (record.appliedAt) {
			if (due) return m.state_follow_up();
			const latest = currentOutcome(record.outcomes);
			return latest
				? m.outcome_dated({ outcome: outcomeNames[latest.type](), date: keepTogether(latest.date) })
				: m.outcome_waiting();
		}
		const written = documentsReady(record);
		if (written !== 'none') return ready[written]();
		return m.state_analysed({ date: formatDate(analysedOn(record)) });
	}
	/** The day of applying, or the closing date before applying. */
	function detail(record: ApplicationRecord) {
		if (record.appliedAt) return m.status_applied({ date: keepTogether(record.appliedAt) });
		const closing = closingDay(record.analysis);
		if (!closing) return;
		const date = keepTogether(closing.day);
		return closing.passed ? m.state_closes_passed({ date }) : m.state_closes({ date });
	}
</script>

<div class="panes three">
	{#if data.records.length || data.unreadable}
		<nav class="pane list tinted stack" aria-labelledby="list-title">
			<div class="group">
				<h2 id="list-title">{m.nav_records()}</h2>
				{#if data.records.length}<p class="hint">{m.records_intro()}</p>{/if}
			</div>
			{#if data.unreadable}
				<p class="notice bad">{m.records_unreadable({ count: data.unreadable })}</p>
			{/if}
			<ul bind:this={list}>
				{#each data.records as record (record.id)}
					{const due = $derived(!!followUp(record)?.due)}
					{const second = $derived(detail(record))}
					<li>
						<a
							href={resolve('/records/[id]', { id: record.id })}
							aria-current={page.params.id === record.id ? 'page' : undefined}
						>
							<strong>{record.analysis.company.name}</strong>
							<span>{record.analysis.role.title}</span>
							<span class={due ? 'due' : 'hint'}>{status(record, due)}</span>
							{#if second}<span class="hint">{second}</span>{/if}
						</a>
					</li>
				{/each}
			</ul>
		</nav>
	{/if}
	{@render children()}
</div>

<style>
	strong {
		font: 600 1.0625rem / 1.3 var(--font-display);
	}
	.due {
		font-size: var(--step-0);
		font-weight: 600;
	}
</style>
