<script lang="ts">
	import { tick } from 'svelte';
	import type { ErrorCode } from '../errors';
	import { m } from '#lib/paraglide/messages.js';
	import type { Certificate } from '../schemas';
	import { addCertificate, moveCertificate, removeCertificate } from '../storage/db';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	type Props = { open: boolean; title: string; hint: string; certificates: Certificate[] };
	let { open, title, hint, certificates = $bindable() }: Props = $props();
	let problem = $state<ErrorCode>();
	let input = $state<HTMLInputElement>();

	async function add(event: Event & { currentTarget: HTMLInputElement }) {
		const field = event.currentTarget;
		const file = field.files?.[0];
		if (!file) return;
		problem = undefined;
		try {
			const { readCertificate } = await import('../pdf/certificates');
			const read = await readCertificate(file);
			const added = read.ok ? await addCertificate(read.data) : read;
			if (added.ok) {
				certificates = added.data;
				notify(m.certificate_added({ name: added.data.at(-1)!.name }));
			} else problem = added.code;
		} catch {
			problem = 'storage';
		}
		// The same file can be chosen again.
		field.value = '';
	}

	async function move({ id, name }: Certificate, by: 1 | -1) {
		problem = undefined;
		try {
			certificates = await moveCertificate(id, by);
		} catch {
			problem = 'storage';
			return;
		}
		const position = certificates.findIndex((certificate) => certificate.id === id) + 1;
		// It was removed in another tab.
		if (!position) {
			input?.focus();
			notify(m.certificate_removed({ name }));
			return;
		}
		notify(m.certificate_moved({ name, position, count: certificates.length }));
		// The row was taken out and put back, which drops the focus. At an end its button is disabled.
		await tick();
		const [up, down] = ['up', 'down'].map(
			(way) => document.getElementById(`${way}-${id}`) as HTMLButtonElement | null
		);
		const [pressed, other] = by < 0 ? [up, down] : [down, up];
		(pressed?.disabled ? other : pressed)?.focus();
	}

	async function remove({ id, name }: Certificate) {
		problem = undefined;
		try {
			certificates = await removeCertificate(id);
			input?.focus();
			notify(m.certificate_removed({ name }));
		} catch {
			problem = 'storage';
		}
	}
</script>

<section class="pane wide" hidden={!open} aria-label={title}>
	<div class="stack content">
		<div class="group">
			{#if open}<h1 tabindex="-1">{title}</h1>{/if}
			<p class="lead">{hint}</p>
		</div>
		<div class="field">
			<label for="certificate">{m.certificate_file()}</label>
			<input
				id="certificate"
				type="file"
				accept="application/pdf"
				aria-describedby="certificate-hint"
				bind:this={input}
				onchange={add}
			/>
			<p class="hint" id="certificate-hint">{m.certificate_file_hint()}</p>
		</div>
		{#if problem}<Problem code={problem} />{/if}
		{#if certificates.length}
			<ol>
				{#each certificates as certificate, index (certificate.id)}
					<li>
						<div class="entry">
							<div class="about">
								<strong>{certificate.name}</strong>
								<span class="hint">{m.doc_pages({ pages: certificate.pages })}</span>
							</div>
							<div class="row">
								<button
									type="button"
									id="up-{certificate.id}"
									disabled={!index}
									onclick={() => move(certificate, -1)}
								>
									{m.certificate_up()} <span class="visually-hidden">{certificate.name}</span>
								</button>
								<button
									type="button"
									id="down-{certificate.id}"
									disabled={index === certificates.length - 1}
									onclick={() => move(certificate, 1)}
								>
									{m.certificate_down()} <span class="visually-hidden">{certificate.name}</span>
								</button>
								<button type="button" onclick={() => remove(certificate)}>
									{m.certificate_remove()} <span class="visually-hidden">{certificate.name}</span>
								</button>
							</div>
						</div>
					</li>
				{/each}
			</ol>
		{:else}
			<p>{m.certificate_empty()}</p>
		{/if}
	</div>
</section>

<style>
	.content {
		max-width: 46rem;
	}
	/* The numbers are the order in the finished file. */
	ol {
		padding-left: 1.75rem;
		border-bottom: 1px solid var(--border);
	}
	li {
		position: relative;
		padding: var(--space-3) 0;
		font-variant-numeric: tabular-nums;
	}
	li::before {
		content: '';
		position: absolute;
		inset: 0 0 auto -1.75rem;
		border-top: 1px solid var(--border);
	}
	.entry {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		justify-content: space-between;
		align-items: center;
	}
	.about {
		display: grid;
		flex: 1 1 12rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}
	strong {
		font-weight: 600;
	}
	button {
		position: relative; /* Keeps its hidden words inside it. */
	}
</style>
