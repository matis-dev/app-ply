<script lang="ts">
	import { z } from 'zod';
	import { m } from '#lib/paraglide/messages.js';
	import { post } from '../api';
	import type { ErrorCode } from '../errors';
	import { providers, type ProviderId } from '../providers';
	import { notify } from './notifications.svelte';
	import Problem from './Problem.svelte';

	type Props = { provider: ProviderId; connected?: boolean };
	let { provider, connected = $bindable(false) }: Props = $props();
	let checking = $state(false);
	let problem = $state<ErrorCode>();

	export async function check() {
		checking = true;
		connected = false;
		problem = undefined;
		const result = await post('/api/provider/check', { provider }, z.literal(true));
		checking = false;
		if (result.ok) {
			connected = true;
			notify(m.connection_ok({ name: providers[provider].name }));
		} else problem = result.code;
	}
</script>

{#if problem}<Problem code={problem} />{/if}
{#if checking}
	<p>{m.connection_checking()}</p>
{:else if connected}
	<p class="connected">{m.connection_ok({ name: providers[provider].name })}</p>
{/if}
<div class="row">
	<button type="button" onclick={check} disabled={checking}>
		{connected || problem ? m.connection_again() : m.connection_check()}
	</button>
</div>

<style>
	.connected {
		color: var(--success);
		font-weight: 600;
	}
</style>
