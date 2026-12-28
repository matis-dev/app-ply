<script lang="ts">
	import { resolve } from '$app/paths';
	import { analysedOn } from '../analyse';
	import { formatDate, formatDay } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import type { ApplicationRecord } from '../schemas';

	type Props = {
		/** Another application that may be for the same job. */
		record: ApplicationRecord;
	};
	let { record }: Props = $props();
</script>

<p class="notice careful">
	{record.appliedAt
		? m.same_job_applied({ date: formatDay(record.appliedAt) })
		: m.same_job_analysed({ date: formatDate(analysedOn(record)) })}
	<a href={resolve('/records/[id]', { id: record.id })}>{m.analyse_earlier_link()}</a>
</p>
