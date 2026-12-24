<script lang="ts">
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
</script>

<svelte:head><title>{m.nav_records()} · {m.app_name()}</title></svelte:head>

<div class="pane stack wide">
	<div class="group">
		<h1 tabindex="-1">{m.records_empty_title()}</h1>
		<p class="lead">{m.records_intro()}</p>
	</div>
	<p>{m.records_empty()}</p>
	<div class="row">
		<a class="button primary" href={resolve('/')}>{m.records_empty_link()}</a>
		<a class="button" href={resolve('/jobs/[[job]]', {})}>{m.nav_jobs()}</a>
	</div>
</div>
