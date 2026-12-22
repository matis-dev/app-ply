<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { formatDate } from '../format';
	import type { ApplicationRecord } from '../schemas';

	let { record }: { record: ApplicationRecord } = $props();
	const role = $derived(record.analysis.role);
	const language = $derived(record.analysis.language);
</script>

<dl>
	<div>
		<dt>{m.sheet_location()}</dt>
		<dd>{role.location}</dd>
	</div>
	<div>
		<dt>{m.sheet_schedule()}</dt>
		<dd>{role.schedule}</dd>
	</div>
	<div>
		<dt>{m.sheet_stack()}</dt>
		<dd>{role.stack.join(', ') || m.sheet_none()}</dd>
	</div>
	<div>
		<dt>{m.sheet_language()}</dt>
		<dd>{language.recommended}</dd>
		<dd class="hint">{language.reason}</dd>
	</div>
	<div>
		<dt>{m.sheet_analysed()}</dt>
		<dd><time datetime={record.createdAt}>{formatDate(record.createdAt)}</time></dd>
	</div>
</dl>
{#if record.url}
	<p>
		<a href={record.url} target="_blank" rel="external noreferrer">{m.sheet_open_posting()}</a>
	</p>
{/if}

<style>
	dl {
		display: grid;
		gap: var(--space-3);
		overflow-wrap: anywhere;
	}
	dt {
		color: var(--text-muted);
		font-size: var(--step-0);
	}
</style>
