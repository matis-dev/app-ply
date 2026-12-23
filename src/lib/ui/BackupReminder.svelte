<script lang="ts">
	import { afterNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { m } from '#lib/paraglide/messages.js';
	import { isBackupDue, watchBackup } from '../storage/db';

	let due = $state(false);
	let panel = $state<HTMLElement>();

	/** Storage that cannot be read has its own message; it needs no reminder. */
	async function check() {
		due = await isBackupDue().catch(() => false);
	}
	// Moving between pages also picks up changes made in another tab.
	afterNavigate(() => void check());
	$effect(() => watchBackup(() => void check()));
</script>

{#if due}
	<button type="button" class="careful" popovertarget="backup-reminder">
		<svg viewBox="0 0 24 24" aria-hidden="true">
			<path d="M12 3 2 20.5h20zM12 10v4.5M12 17.5v.01" />
		</svg>
		<span>{m.backup_due_button()}</span>
	</button>
	<div id="backup-reminder" class="careful stack" popover bind:this={panel}>
		<p>{m.backup_due()}</p>
		<a href={resolve('/settings')} onclick={() => panel?.hidePopover()}>{m.backup_due_link()}</a>
	</div>
{/if}

<style>
	button {
		display: inline-flex;
		gap: var(--space-2);
		align-items: center;
		justify-content: center;
		min-width: 2.75rem;
		padding-inline: var(--space-3);
		border-color: transparent;
		font-size: var(--step-0);
		anchor-name: --backup-reminder;
	}
	button:hover:not(:disabled) {
		background: var(--warning-bg);
		border-color: var(--warning);
	}
	button:focus-visible {
		outline-color: var(--cover-ink);
	}
	svg {
		width: 1.125rem;
		height: 1.125rem;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
	}
	/* Hangs under the button, lined up with its right edge. */
	[popover] {
		position-anchor: --backup-reminder;
		position-area: bottom span-left;
		inset: auto;
		width: 17rem;
		margin: var(--space-1) 0 0;
		padding: var(--space-4);
		gap: var(--space-3);
		border: 1px solid var(--border-control);
		border-radius: var(--radius);
		box-shadow: 0 6px 18px var(--shadow);
		font-size: var(--step-0);
	}
	/* `.stack` sets a display, which would otherwise show the panel while it is closed. */
	[popover]:not(:popover-open) {
		display: none;
	}
	/* A phone has no room for the words in the header, or for a panel beside the button. */
	@media (max-width: 40rem) {
		span {
			position: absolute;
			width: 1px;
			height: 1px;
			overflow: hidden;
			clip-path: inset(50%);
			white-space: nowrap;
		}
		[popover] {
			position-area: none;
			top: anchor(bottom);
			right: var(--space-4);
		}
	}
</style>
