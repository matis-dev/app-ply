<script lang="ts">
	import { resolve } from '$app/paths';
	import { withoutBlanks } from '../documents/edit';
	import type { Fit } from '../documents/fit';
	import type { ErrorCode } from '../errors';
	import { m } from '#lib/paraglide/messages.js';
	import { cvLengths, type CvFacts, type CvLength, type DocumentPageData } from '../schemas';
	import { saveLength, saveTemplate } from '../storage/db';
	import { templateIds, type TemplateId } from '../templates';
	import { lengthNames } from './length-names';
	import { notify } from './notifications.svelte.ts';
	import PagePreview from './PagePreview.svelte';
	import Problem from './Problem.svelte';
	import { templateNames } from './template-names';

	type Props = {
		open: boolean;
		title: string;
		hint: string;
		facts?: CvFacts;
		photo?: string;
		template: TemplateId;
		length: CvLength;
	};
	let {
		open,
		title,
		hint,
		facts,
		photo,
		template = $bindable(),
		length = $bindable()
	}: Props = $props();

	let fits = $state<Partial<Record<TemplateId, Fit>>>({});
	let problem = $state<ErrorCode>();

	const content = $derived.by(() => {
		if (!facts) return undefined;
		const { languages, ...rest } = $state.snapshot(facts);
		return withoutBlanks({ ...rest, languages: languages.en });
	});

	const previews = $derived<Partial<Record<TemplateId, DocumentPageData>>>(
		open && content
			? Object.fromEntries(
					templateIds.map((id) => [
						id,
						{
							type: 'cv',
							language: 'en',
							length,
							template: id,
							content,
							...(photo && { photo })
						}
					])
				)
			: {}
	);

	function fitText(fit?: Fit): string {
		if (!fit) return '';
		if (fit.linesTooMany) return m.doc_too_long({ lines: fit.linesTooMany });
		if (length === 'more' || fit.pages > 1) return m.doc_pages({ pages: fit.pages });
		return fit.scale < 1 ? m.doc_fits_smaller() : m.doc_fits();
	}

	async function chooseTemplate() {
		problem = undefined;
		try {
			await saveTemplate(template);
			notify(m.map_template_saved({ name: templateNames[template].name() }));
		} catch {
			problem = 'storage';
		}
	}

	async function chooseLength() {
		problem = undefined;
		try {
			await saveLength(length);
			notify(m.template_length_saved({ length: lengthNames[length]() }));
		} catch {
			problem = 'storage';
		}
	}
</script>

<section class="pane wide stack" hidden={!open} aria-label={title}>
	<div class="head">
		<div class="group">
			{#if open}<h1 tabindex="-1">{title}</h1>{/if}
			<p class="lead">{hint}</p>
		</div>
		<fieldset class="length" aria-describedby="default-length-hint">
			<legend>{m.doc_length()}</legend>
			<div class="segments">
				{#each cvLengths as value (value)}
					<label>
						<input
							type="radio"
							name="default-length"
							{value}
							bind:group={length}
							onchange={chooseLength}
						/>
						{lengthNames[value]()}
					</label>
				{/each}
			</div>
			<p class="hint" id="default-length-hint">
				{length === 'one' ? m.doc_length_one_hint() : m.doc_length_more_hint()}
			</p>
		</fieldset>
	</div>

	{#if problem}<Problem code={problem} />{/if}
	{#if !facts}
		<p class="notice careful">
			{m.template_empty_details()}
			<a href={resolve('/profile/[[section=profileSection]]', { section: 'person' })}>
				{m.cv_link()}
			</a>
		</p>
	{/if}

	<fieldset class="field">
		<legend class="visually-hidden">{m.doc_template()}</legend>
		<div class="gallery">
			{#each templateIds as id (id)}
				<div class="card">
					{#if previews[id]}
						<div class="sheet" aria-hidden="true">
							<PagePreview
								page={previews[id]}
								decorative
								onfit={(result: Fit) => (fits[id] = result)}
							/>
						</div>
					{/if}
					<div class="meta">
						<input
							id="profile-template-{id}"
							type="radio"
							name="profile-template"
							value={id}
							bind:group={template}
							onchange={chooseTemplate}
							aria-describedby={previews[id] && fits[id]
								? `profile-template-${id}-hint profile-template-${id}-fit`
								: `profile-template-${id}-hint`}
						/>
						<label for="profile-template-{id}">{templateNames[id].name()}</label>
						<p class="hint" id="profile-template-{id}-hint">{templateNames[id].hint()}</p>
						{#if previews[id] && fits[id]}
							<p
								class={[
									'status',
									{
										fits: length === 'one' && !fits[id]?.linesTooMany,
										long: !!fits[id]?.linesTooMany
									}
								]}
								id="profile-template-{id}-fit"
							>
								{fitText(fits[id])}
							</p>
						{/if}
					</div>
				</div>
			{/each}
		</div>
	</fieldset>
</section>

<style>
	/* structure: live contact-sheet gallery · palette: bordeaux/register
	   type: Source Serif 4 / IBM Plex Sans · signature: five real A4 sheets with live fit status */
	.head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-4) var(--space-6);
		justify-content: space-between;
		align-items: start;
		padding-bottom: var(--space-4);
		border-bottom: 1px solid var(--border);
	}
	.length {
		min-width: 0;
		max-width: 30rem;
	}
	.length > .hint {
		margin-top: var(--space-2);
	}
	.gallery {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(min(100%, 16rem), 1fr));
		gap: var(--space-4);
		align-items: stretch;
	}
	.card {
		position: relative;
		display: grid;
		grid-template-columns: minmax(0, 1fr);
		grid-template-rows: auto 1fr;
		gap: var(--space-3);
		padding: var(--space-3);
		background: var(--canvas);
		border: 1px solid var(--border-control);
		border-radius: var(--radius);
	}
	.card:hover {
		border-color: var(--text);
		background: var(--tint);
	}
	.card:has(:checked) {
		border-color: var(--action);
		box-shadow: 0 0 0 1px var(--action);
		background: var(--tint);
	}
	.card:has(:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.sheet {
		aspect-ratio: 210 / 297;
		overflow: hidden;
		border: 1px solid var(--border);
		background: #fff;
		pointer-events: none;
	}
	.meta {
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		grid-template-rows: auto 1fr auto;
		gap: var(--space-1) var(--space-3);
		align-items: start;
	}
	.meta input {
		position: relative;
		z-index: 1;
		width: 1.25rem;
		height: 1.25rem;
		margin: 0.1rem 0 0;
		cursor: pointer;
	}
	.meta input:focus-visible {
		outline: none; /* The surrounding card carries the focus ring. */
	}
	.meta label {
		font-size: var(--step-1);
		line-height: 1.35;
		cursor: pointer;
	}
	.meta label::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.meta .hint,
	.status {
		grid-column: 2;
		line-height: 1.35;
	}
	.status {
		font-size: var(--step-0);
		font-weight: 600;
		color: var(--text-muted);
	}
	.status.fits {
		color: var(--success);
	}
	.status.long {
		color: var(--danger);
	}
</style>
