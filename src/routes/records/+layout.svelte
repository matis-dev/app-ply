<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';
	import { formatDate, formatDay } from '#lib/format.ts';
	import { m } from '#lib/paraglide/messages.js';

	let { data, children }: LayoutProps = $props();
</script>

<div class="stack">
	<h1 tabindex="-1">{m.nav_records()}</h1>
	{#if data.unreadable}<p>{m.records_unreadable({ count: data.unreadable })}</p>{/if}
	{#if data.backupDue}
		<p>
			{m.backup_due()}
			<a href={resolve('/settings')}>{m.backup_due_link()}</a>
		</p>
	{/if}
	{#if data.records.length}
		<div class="panes">
			<ul>
				{#each data.records as { id, createdAt, analysis, appliedAt } (id)}
					<li>
						<a
							href={resolve('/records/[id]', { id })}
							aria-current={page.params.id === id ? 'page' : undefined}
						>
							<strong>{analysis.company.name}</strong>
							<span>{analysis.role.title}</span>
							<span class="hint">
								{formatDate(createdAt)} · {appliedAt
									? m.status_applied({ date: formatDay(appliedAt) })
									: m.status_considering()}
							</span>
						</a>
					</li>
				{/each}
			</ul>
			{@render children()}
		</div>
	{:else}
		{@render children()}
	{/if}
</div>

<style>
	ul {
		list-style: none;
		border-top: 1px solid var(--border);
	}
	a[href*='records'] {
		display: grid;
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--border);
		text-decoration: none;
		overflow-wrap: anywhere;
	}
	li a:hover {
		background: var(--surface);
	}
	li a[aria-current] {
		background: var(--surface);
		box-shadow: inset 4px 0 0 var(--text);
	}
	strong {
		font: 700 var(--step-2) / 1.25 var(--font-display);
		text-transform: uppercase;
	}
</style>
