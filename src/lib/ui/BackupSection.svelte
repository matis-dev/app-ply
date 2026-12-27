<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { download } from '../download';
	import type { ErrorCode } from '../errors';
	import { formatDate, today } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import type { Backup } from '../schemas';
	import {
		exportAll,
		importAll,
		listRecords,
		noteBackup,
		readBackup,
		toBackupFile
	} from '../storage/db';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	let problem = $state<ErrorCode>();
	let input = $state<HTMLInputElement>();
	let dialog = $state<HTMLDialogElement>();
	let pending = $state.raw<{ backup: Backup; here: number }>();

	async function save() {
		problem = undefined;
		try {
			const { backup, unreadable } = await exportAll();
			const file = toBackupFile(backup);
			if (!file.ok) {
				problem = file.code;
				return;
			}
			download(file.data, `app-ply-backup-${today()}.json`);
			await noteBackup(backup.exportedAt);
			notify(unreadable ? m.backup_incomplete({ count: unreadable }) : m.backup_downloaded());
		} catch {
			problem = 'storage';
		}
	}

	async function choose(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		if (!file) return;
		problem = undefined;
		const result = await readBackup(file);
		if (!result.ok) {
			problem = result.code;
			return;
		}
		try {
			const { records, unreadable } = await listRecords();
			pending = { backup: result.data, here: records.length + unreadable };
			dialog?.showModal();
		} catch {
			problem = 'storage';
		}
	}

	async function replace() {
		if (!pending) return;
		const { backup } = pending;
		dialog?.close();
		try {
			await importAll(backup);
			await goto(resolve('/records'), { invalidateAll: true });
			notify(m.backup_restored());
		} catch {
			problem = 'storage';
		}
	}

	/** However the dialog closes, the same file can be chosen again. */
	function closed() {
		if (!input) return;
		input.value = '';
		input.focus();
	}
</script>

<section class="stack" aria-label={m.backup_title()}>
	<div class="row"><button type="button" onclick={save}>{m.backup_download()}</button></div>
	<div class="field">
		<label for="backup">{m.backup_file()}</label>
		<input
			id="backup"
			type="file"
			accept="application/json,.json"
			bind:this={input}
			onchange={choose}
		/>
	</div>
	{#if problem}<Problem code={problem} />{/if}
</section>

<dialog bind:this={dialog} aria-labelledby="backup-title" onclose={closed}>
	<div class="stack">
		<h2 id="backup-title">{m.backup_confirm_title()}</h2>
		{#if pending}
			<p>
				{m.backup_confirm({
					here: pending.here,
					there: pending.backup.records.length,
					date: formatDate(pending.backup.exportedAt)
				})}
			</p>
		{/if}
		<div class="row">
			<button type="button" onclick={() => dialog?.close()}>{m.backup_keep()}</button>
			<button type="button" class="danger" onclick={replace}>{m.backup_replace()}</button>
		</div>
	</div>
</dialog>
