<script lang="ts">
	import { onDestroy } from 'svelte';
	import { z } from 'zod';
	import { m } from '#lib/paraglide/messages.js';
	import { post } from '../api';
	import type { ErrorCode } from '../errors';
	import { providers, type ProviderId } from '../providers';
	import { notify } from './notifications.svelte';
	import Problem from './Problem.svelte';

	type Props = { provider: ProviderId; connected?: boolean };
	let { provider, connected = $bindable(false) }: Props = $props();
	let controller = $state<AbortController>();
	let problem = $state<ErrorCode>();

	export async function check() {
		controller?.abort();
		const run = (controller = new AbortController());
		connected = false;
		problem = undefined;
		const result = await post('check', { provider }, z.literal(true), run.signal);
		if (controller !== run) return;
		controller = undefined;
		if (result.ok) {
			connected = true;
			notify(m.connection_ok({ name: providers[provider].name }));
		} else problem = result.code;
	}

	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

{#if problem}<Problem code={problem} />{/if}
{#if controller}
	<p>{m.connection_checking()}</p>
{:else if connected}
	<p class="connected">{m.connection_ok({ name: providers[provider].name })}</p>
{/if}
<div class="row">
	<button type="button" onclick={check} disabled={!!controller}>
		{connected || problem ? m.connection_again() : m.connection_check()}
	</button>
</div>

<style>
	.connected {
		color: var(--success);
		font-weight: 600;
	}
</style>
