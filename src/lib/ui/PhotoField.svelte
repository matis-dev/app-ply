<script lang="ts">
	import type { ErrorCode } from '../errors';
	import { m } from '#lib/paraglide/messages.js';
	import { readPhoto } from '../photo';
	import { deletePhoto, savePhoto } from '../storage/db';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	let { photo: stored }: { photo?: string } = $props();
	// svelte-ignore state_referenced_locally
	let photo = $state(stored);
	let problem = $state<ErrorCode>();
	let input = $state<HTMLInputElement>();

	async function choose(event: Event & { currentTarget: HTMLInputElement }) {
		const file = event.currentTarget.files?.[0];
		if (!file) return;
		problem = undefined;
		const result = await readPhoto(file);
		if (!result.ok) {
			problem = result.code;
			return;
		}
		try {
			await savePhoto(result.data);
			photo = result.data;
			notify(m.photo_saved());
		} catch {
			problem = 'storage';
		}
	}
	async function remove() {
		problem = undefined;
		try {
			await deletePhoto();
			photo = undefined;
			if (input) input.value = '';
			input?.focus();
			notify(m.photo_removed());
		} catch {
			problem = 'storage';
		}
	}
</script>

<div class="field">
	<label for="photo">{m.photo_file()}</label>
	<input
		id="photo"
		type="file"
		accept="image/png,image/jpeg,image/webp"
		aria-describedby="photo-hint"
		bind:this={input}
		onchange={choose}
	/>
	<p class="hint" id="photo-hint">{m.photo_hint()}</p>
</div>
{#if problem}<Problem code={problem} />{/if}
{#if photo}
	<div class="row">
		<img src={photo} alt={m.photo_alt()} />
		<button type="button" onclick={remove}>{m.photo_remove()}</button>
	</div>
{/if}

<style>
	img {
		width: 7rem;
		height: 7rem;
		object-fit: cover;
		background: #fff;
	}
</style>
