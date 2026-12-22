<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import { formatDate, formatDay } from '#lib/format.ts';
	import { documentsReady } from '#lib/next-step.ts';
	import { m } from '#lib/paraglide/messages.js';
	import type { ApplicationRecord } from '#lib/schemas.ts';

	let { data, children }: LayoutProps = $props();

	const ready = { letter: m.state_letter, cv: m.state_cv, both: m.state_both };
	function state(record: ApplicationRecord) {
		if (record.appliedAt) return m.status_applied({ date: formatDay(record.appliedAt) });
		const written = documentsReady(record);
		if (written !== 'none') return ready[written]();
		return m.state_analysed({ date: formatDate(record.createdAt) });
	}
</script>

<div class="panes three">
	{#if data.records.length || data.unreadable || data.backupDue}
		<nav class="pane list tinted stack" aria-labelledby="list-title">
			<div class="group">
				<h2 id="list-title">{m.nav_records()}</h2>
				{#if data.records.length}<p class="hint">{m.records_intro()}</p>{/if}
			</div>
			{#if data.unreadable}
				<p class="notice bad">{m.records_unreadable({ count: data.unreadable })}</p>
			{/if}
			{#if data.backupDue}
				<p class="notice careful">
					{m.backup_due()}
					<a href={resolve('/settings')}>{m.backup_due_link()}</a>
				</p>
			{/if}
			<ul>
				{#each data.records as record (record.id)}
					<li>
						<a
							href={resolve('/records/[id]', { id: record.id })}
							aria-current={page.params.id === record.id ? 'page' : undefined}
						>
							<strong>{record.analysis.company.name}</strong>
							<span>{record.analysis.role.title}</span>
							<span class="hint">{state(record)}</span>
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
</style>
