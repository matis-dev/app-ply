<script lang="ts">
	import type { Snippet } from 'svelte';
	import { errorMessages, type ErrorCode } from '../errors';
	import { m } from '#lib/paraglide/messages.js';
	import { notify } from './notifications.svelte.ts';

	type Props = {
		code: ErrorCode;
		/** Leaves the focus where it is, so nothing announces it: the caller has to `notify`. */
		quiet?: boolean;
		children?: Snippet;
	};
	let { code, quiet = false, children }: Props = $props();
	/** What to run in the project folder when the helper is the problem. */
	const commands: Partial<Record<ErrorCode, string>> = {
		'helper-missing': 'pnpm helper:install',
		'helper-outdated': 'pnpm build && pnpm helper:install'
	};
	const command = $derived(commands[code]);

	async function copy(text: string) {
		await navigator.clipboard.writeText(text);
		notify(m.copied());
	}
</script>

{#snippet body()}
	<p>{errorMessages[code]()}</p>
	{#if command}
		<div class="row">
			<code>{command}</code>
			<button type="button" onclick={() => copy(command)}>{m.copy()}</button>
		</div>
	{/if}
	{#if children}<div class="row">{@render children()}</div>{/if}
{/snippet}

{#if quiet}
	<div class="problem">{@render body()}</div>
{:else}
	<!-- Taking focus is the announcement, so this is not also a live region. -->
	<div class="problem" tabindex="-1" {@attach (node: HTMLElement) => node.focus()}>
		{@render body()}
	</div>
{/if}

<style>
	.problem {
		display: grid;
		gap: var(--space-3);
		padding: var(--space-4);
		background: var(--danger-bg);
		border: 1px solid var(--danger);
		border-radius: var(--radius);
	}
	p {
		color: var(--danger);
		font-weight: 600;
	}
</style>
