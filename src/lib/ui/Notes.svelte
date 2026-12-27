<script lang="ts">
	import { m } from '#lib/paraglide/messages.js';
	import { NOTES_MAX } from '../schemas';
	import { updateRecord } from '../storage/db';
	import TextField from './TextField.svelte';

	type Props = {
		id: string;
		initial?: string;
	};
	let { id, initial }: Props = $props();
	// Owned here inside `{#key id}` so a reload does not overwrite text that failed to save.
	// svelte-ignore state_referenced_locally
	let text = $state(initial ?? '');
	let failed = $state(false);
	let latest = 0;

	async function save() {
		const token = ++latest;
		const notes = text;
		try {
			const stored = await updateRecord(id, { notes });
			if (token !== latest) return;
			failed = !stored;
		} catch {
			if (token !== latest) return;
			failed = true;
		}
	}
</script>

<section class="group">
	<h2>{m.notes_title()}</h2>
	<div>
		<TextField
			label={m.notes_label()}
			rows={4}
			maxlength={NOTES_MAX}
			hint={m.notes_hint()}
			bind:value={text}
			oninput={save}
		/>
		<div role="alert">
			{#if failed}<p class="notice bad">{m.notes_not_saved()}</p>{/if}
		</div>
	</div>
</section>

<style>
	[role='alert'] p {
		margin-top: var(--space-2);
	}
</style>
