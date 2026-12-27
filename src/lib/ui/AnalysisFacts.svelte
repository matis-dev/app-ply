<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { analysedOn } from '../analyse';
	import { formatDate, formatDay } from '../format';
	import { closingDay, statedFacts } from '../posting-facts';
	import type { ApplicationRecord } from '../schemas';

	let { record }: { record: ApplicationRecord } = $props();
	const role = $derived(record.analysis.role);
	const language = $derived(record.analysis.language);
	const facts = $derived(statedFacts(record.analysis));
	const closing = $derived(closingDay(record.analysis));
	const date = $derived(analysedOn(record));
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
	{#if facts.salary}
		<div>
			<dt>{m.sheet_salary()}</dt>
			<dd>{facts.salary}</dd>
		</div>
	{/if}
	{#if closing}
		<div>
			<dt>{m.sheet_closes()}</dt>
			<dd><time datetime={closing.day}>{formatDay(closing.day)}</time></dd>
			{#if closing.passed}<dd class="hint">{m.sheet_closes_passed()}</dd>{/if}
		</div>
	{:else if facts.closes}
		<div>
			<dt>{m.sheet_closes()}</dt>
			<dd>{facts.closes}</dd>
		</div>
	{/if}
	<div>
		<dt>{m.sheet_stack()}</dt>
		<dd>{role.stack.join(', ') || m.sheet_none()}</dd>
	</div>
	{#if facts.contact}
		<div>
			<dt>{m.sheet_contact()}</dt>
			<dd>{facts.contact}</dd>
		</div>
	{/if}
	{#if facts.reference}
		<div>
			<dt>{m.sheet_reference()}</dt>
			<dd>{facts.reference}</dd>
		</div>
	{/if}
	<div>
		<dt>{m.sheet_language()}</dt>
		<dd>{language.recommended}</dd>
		<dd class="hint">{language.reason}</dd>
	</div>
	<div>
		<dt>{m.sheet_analysed()}</dt>
		<dd><time datetime={date}>{formatDate(date)}</time></dd>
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
