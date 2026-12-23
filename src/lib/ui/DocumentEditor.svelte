<script lang="ts">
	import { onDestroy } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { post, postForPdf } from '../api';
	import { buildCv } from '../documents/build-cv';
	import { cvWording, newDocuments, shortenRequest, toPage } from '../documents/edit';
	import { formatPeriod, labels } from '../documents/labels';
	import { toImage } from '../documents/to-image';
	import { download } from '../download';
	import { errorMessages, fail, type ErrorCode } from '../errors';
	import { fileName } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import {
		cvReply,
		languages,
		letterReply,
		REQUEST_MAX,
		type ApplicationRecord,
		type CvFacts,
		type Documents,
		type DocumentType,
		type Settings
	} from '../schemas';
	import { updateRecord } from '../storage/db';
	import { templateIds, type TemplateId } from '../templates';
	import ApplicationViews from './ApplicationViews.svelte';
	import LinesField from './LinesField.svelte';
	import { notify } from './notifications.svelte.ts';
	import PagePreview from './PagePreview.svelte';
	import Problem from './Problem.svelte';
	import TextField from './TextField.svelte';

	type Props = {
		title: string;
		/** Comes from the address and can change while a text is being written. */
		type: DocumentType;
		record: ApplicationRecord;
		settings: Settings;
		profile: string;
		facts: CvFacts;
		photo?: string;
	};
	const IMAGE_TYPES = ['png', 'jpeg'] as const;
	const languageNames = { de: m.language_de, en: m.language_en };
	const templates: Record<TemplateId, { name: () => string; hint: () => string }> = {
		styled: { name: m.template_styled, hint: m.template_styled_hint },
		editorial: { name: m.template_editorial, hint: m.template_editorial_hint },
		swiss: { name: m.template_swiss, hint: m.template_swiss_hint },
		brief: { name: m.template_brief, hint: m.template_brief_hint },
		plain: { name: m.template_plain, hint: m.template_plain_hint }
	};
	let { title, type, record, settings, profile, facts, photo }: Props = $props();

	// svelte-ignore state_referenced_locally
	let documents = $state<Documents>(record.documents ?? newDocuments(record.analysis));
	let interrupted = $state(documents.running);
	let controller = $state<AbortController>();
	/** Which text the run is for. */
	let writing = $state<DocumentType>();
	/** `kind` is the document it is about. Without one it is about both. */
	type Failure = { code: ErrorCode; kind?: DocumentType };
	let problem = $state<Failure>();
	let fileProblem = $state<Failure>();
	let heading = $state<HTMLElement>();
	let making = $state(false);
	let linesTooMany = $state(0);

	const letter = $derived(documents.letter[documents.language]);
	const cv = $derived(documents.cv[documents.language]);
	const version = $derived(type === 'letter' ? letter : cv);
	const page = $derived(toPage({ ...documents, type }, photo));
	const busy = $derived(!!controller && writing === type);
	const waiting = $derived(!!controller && !busy);
	const isElsewhere = (failure?: Failure) => !!failure?.kind && failure.kind !== type;
	const originals = $derived(new Map(facts.jobs.map(({ id, bullets }) => [id, bullets])));

	async function save() {
		try {
			const stored = await updateRecord(record.id, {
				documents: { ...$state.snapshot(documents), type }
			});
			if (!stored) problem = { code: 'storage' };
		} catch {
			problem = { code: 'storage' };
		}
	}

	/** Asks for one text and puts it in place. The text before it stays as the undo step. */
	async function ask(kind: DocumentType, request: string | undefined, signal: AbortSignal) {
		const { language } = documents;
		const base = { settings, profile, posting: record.postingText, language };
		if (kind === 'letter') {
			const { name, title, contact } = facts;
			const before = $state.snapshot(letter?.current);
			const text = before && {
				greeting: before.greeting,
				body: before.body,
				closing: before.closing
			};
			const { company, role, fit } = record.analysis;
			const reply = await post(
				'letter',
				{ ...base, analysis: { company, role, fit }, revision: request && { text, request } },
				letterReply,
				signal
			);
			if (!reply.ok) return reply;
			const current = { name, title, contact, ...reply.data };
			return {
				ok: true,
				data: () => (documents.letter[language] = { current, previous: before, request: '' })
			} as const;
		}
		const before = $state.snapshot(cv?.current);
		const text = before && cvWording(before);
		const reply = await post(
			'cv',
			{
				...base,
				jobs: facts.jobs,
				skills: facts.skills,
				revision: request && { text, request }
			},
			cvReply,
			signal
		);
		if (!reply.ok) return reply;
		const current = buildCv(facts, reply.data, language);
		return {
			ok: true,
			data: () => (documents.cv[language] = { current, previous: before, request: '' })
		} as const;
	}

	async function write(request?: string) {
		const run = (controller = new AbortController());
		const kind = (writing = type);
		problem = undefined;
		interrupted = false;
		documents.running = true;
		notify(m.doc_running());
		await save();
		const reply = await ask(kind, request, run.signal);
		// The page was left: the record stays marked as running, so coming back says so.
		if (controller !== run) return;
		controller = undefined;
		documents.running = false;
		if (reply.ok) {
			reply.data();
			notify(m.doc_done());
		} else {
			problem = { code: reply.code, kind };
			if (isElsewhere(problem))
				notify(reply.code === 'cancelled' ? m.error_cancelled() : m.doc_other_failed());
		}
		await save();
		await invalidate('apply:records');
	}

	async function undo() {
		if (!version?.previous) return;
		version.current = version.previous;
		version.previous = undefined;
		notify(m.doc_undone());
		await save();
		await invalidate('apply:records');
	}

	async function saveFile(format: 'pdf' | 'png' | 'jpeg') {
		if (!page) return;
		// The other document can be opened while the file is made, so everything is read first.
		const kind = page.type;
		const parts = [page.content.name, labels[page.language][kind], record.analysis.company.name];
		making = true;
		fileProblem = undefined;
		notify(m.doc_making());
		const pdf = await postForPdf(page);
		const file = pdf.ok && format !== 'pdf' ? await asImage(pdf.data, format) : pdf;
		making = false;
		if (!file.ok) {
			fileProblem = { code: file.code, kind };
			if (isElsewhere(fileProblem)) notify(errorMessages[file.code]());
			return;
		}
		download(file.data, fileName(parts, format === 'jpeg' ? 'jpg' : format));
		notify(m.doc_downloaded());
	}
	/** The button that was pressed goes away, so the focus moves to the heading. */
	function cancelOther() {
		controller?.abort();
		heading?.focus();
	}
	async function asImage(pdf: Blob, format: 'png' | 'jpeg') {
		try {
			const { getDocument } = await import('../pdf/pdfjs');
			return await toImage(pdf, format, getDocument);
		} catch {
			return fail('render-failed');
		}
	}

	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

{#snippet writeActions()}
	{#if interrupted}<p class="notice careful">{m.doc_interrupted()}</p>{/if}
	<div class="row">
		<button
			type="button"
			class={{ primary: !version }}
			disabled={!!controller}
			aria-describedby={waiting ? 'write-hint' : undefined}
			onclick={() => write()}
		>
			{version ? m.doc_again() : type === 'letter' ? m.doc_write_letter() : m.doc_write_cv()}
		</button>
		{#if version?.previous}
			<button type="button" disabled={!!controller} onclick={undo}>{m.doc_undo()}</button>
		{/if}
		{#if busy}
			<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
		{/if}
		{#if waiting}<p class="hint" id="write-hint">{m.doc_wait()}</p>{/if}
	</div>
	{#if problem && !isElsewhere(problem)}<Problem code={problem.code} />{/if}
{/snippet}

<section class="pane">
	<div class="stack result">
		<ApplicationViews id={record.id} current={type} />
		{#if waiting}
			<div class="notice careful row">
				<p>{m.doc_other_running()}</p>
				<button type="button" onclick={cancelOther}>{m.cancel()}</button>
			</div>
		{:else if isElsewhere(problem) && problem?.code !== 'cancelled'}
			<p class="notice bad">{m.doc_other_failed()}</p>
		{/if}
		{#if busy}
			<article class="stack" aria-labelledby="writing" aria-busy="true">
				<h2 id="writing">{m.doc_running()}</h2>
				<div class="progress"></div>
				<p>{m.doc_running_hint()}</p>
			</article>
		{:else if page}
			<div class="group">
				<div class={['fit', { long: linesTooMany }]}>
					<p id="fit">
						{linesTooMany ? m.doc_too_long({ lines: linesTooMany }) : m.doc_fits()}
					</p>
					{#if linesTooMany}
						<button
							type="button"
							disabled={!!controller}
							aria-describedby={waiting ? 'write-hint' : undefined}
							onclick={() => write(shortenRequest(linesTooMany, { ...documents, type }))}
						>
							{m.doc_shorten()}
						</button>
					{/if}
				</div>
				<div class="row">
					<button
						type="button"
						class="primary"
						disabled={!!linesTooMany || making}
						aria-describedby="fit"
						onclick={() => saveFile('pdf')}
					>
						{making ? m.doc_making() : m.doc_pdf()}
					</button>
					{#each IMAGE_TYPES as format (format)}
						<button
							type="button"
							disabled={!!linesTooMany || making}
							aria-describedby="fit"
							onclick={() => saveFile(format)}
						>
							{format.toUpperCase()}
						</button>
					{/each}
				</div>
			</div>
			{#if fileProblem && !isElsewhere(fileProblem)}<Problem code={fileProblem.code} />{/if}
			<PagePreview {page} onfit={(lines: number) => (linesTooMany = lines)} />
		{:else}
			<div class="group">
				<h2>{type === 'letter' ? m.doc_empty_letter() : m.doc_empty_cv()}</h2>
				<p>{m.doc_empty_hint()}</p>
			</div>
		{/if}
	</div>
</section>

<form
	class="pane details stack"
	oninput={save}
	onchange={save}
	onsubmit={(event) => event.preventDefault()}
>
	<div class="group">
		<h1 tabindex="-1" bind:this={heading}>{title}</h1>
		<p class="hint">{type === 'letter' ? m.doc_intro_letter() : m.doc_intro_cv()}</p>
	</div>
	<fieldset disabled={!!controller}>
		<legend>{m.doc_language()}</legend>
		<div class="segments">
			{#each languages as language (language)}
				<label>
					<input type="radio" name="language" value={language} bind:group={documents.language} />
					{languageNames[language]()}
				</label>
			{/each}
		</div>
	</fieldset>
	<!-- Until there is a text, writing it is the main action, and no template changes what it says. -->
	{#if !version}{@render writeActions()}{/if}
	<fieldset class="field">
		<legend>{m.doc_template()}</legend>
		{#each templateIds as template (template)}
			<div class="choice">
				<input
					id="template-{template}"
					type="radio"
					name="template"
					value={template}
					bind:group={documents.template}
					aria-describedby="template-{template}-hint"
				/>
				<label for="template-{template}">{templates[template].name()}</label>
				<span class="hint" id="template-{template}-hint">{templates[template].hint()}</span>
			</div>
		{/each}
	</fieldset>
	{#if photo}
		<label class="check">
			<input type="checkbox" bind:checked={documents.photo[type]} />{m.doc_photo()}
		</label>
	{:else}
		<p class="hint">
			{m.doc_photo_none()}
			<a href={resolve('/profile/[[section=profileSection]]', { section: 'person' })}>
				{m.doc_photo_add()}
			</a>
		</p>
	{/if}

	{#if version}
		{@render writeActions()}
		<fieldset class="stack" disabled={busy}>
			<legend class="visually-hidden">{m.doc_revise()}</legend>
			<div class="field">
				<label for="request">{m.doc_request()}</label>
				<textarea
					id="request"
					rows="3"
					maxlength={REQUEST_MAX}
					bind:value={version.request}
					aria-describedby="request-hint"></textarea>
				<p class="hint" id="request-hint">{m.doc_request_hint()}</p>
			</div>
			<div class="row">
				<button
					type="button"
					disabled={!version.request.trim() || !!controller}
					aria-describedby={waiting ? 'write-hint' : undefined}
					onclick={() => write(version.request)}
				>
					{m.doc_revise()}
				</button>
			</div>
		</fieldset>
	{/if}

	{#if type === 'letter' && letter}
		<fieldset class="stack" disabled={busy}>
			<legend class="visually-hidden">{m.doc_letter()}</legend>
			<TextField label={m.doc_greeting()} bind:value={letter.current.greeting} />
			<TextField label={m.doc_body()} rows={16} maxlength={6000} bind:value={letter.current.body} />
			<p class="hint">{m.doc_body_hint()}</p>
			<TextField label={m.doc_closing()} bind:value={letter.current.closing} />
		</fieldset>
	{:else if type === 'cv' && cv}
		<fieldset class="stack" disabled={busy}>
			<legend class="visually-hidden">{m.doc_cv()}</legend>
			<p class="hint">
				{m.cv_facts_fixed()}
				<a href={resolve('/profile/[[section=profileSection]]', { section: 'jobs' })}>
					{m.cv_link()}
				</a>
			</p>
			<TextField label={m.cv_summary()} rows={5} maxlength={3000} bind:value={cv.current.summary} />
			{#each cv.current.jobs as job (job.id)}
				<fieldset class="stack">
					<legend>
						{job.title}, {job.employer} ({formatPeriod(job, documents.language)})
					</legend>
					<LinesField label={m.cv_bullets()} bind:lines={job.bullets} />
					{#if originals.get(job.id)?.length}
						<details>
							<summary>{m.cv_original()}</summary>
							<ul>
								{#each originals.get(job.id) as bullet, index (index)}<li>{bullet}</li>{/each}
							</ul>
						</details>
					{/if}
				</fieldset>
			{/each}
			{#each cv.current.skills as group, index (index)}
				<fieldset>
					<legend>{group.name}</legend>
					<LinesField label={m.cv_group_items()} bind:lines={group.items} />
				</fieldset>
			{/each}
		</fieldset>
	{/if}
</form>

<style>
	.result {
		max-width: 46rem;
		margin-inline: auto;
	}
	/* The page stays in view while a long text is edited beside it. */
	@media (min-width: 69rem) {
		.result {
			position: sticky;
			top: 0;
			max-height: 100vh;
			overflow-y: auto;
			padding: var(--space-2) var(--space-2) var(--space-4);
			margin-top: calc(-1 * var(--space-2));
		}
	}
	.choice {
		position: relative;
		display: grid;
		grid-template-columns: auto minmax(0, 1fr);
		gap: 0 var(--space-3);
		align-items: center;
		min-height: 2.75rem;
		padding: var(--space-2) var(--space-3);
		background: var(--canvas);
		border: 1px solid var(--border-control);
		border-radius: var(--radius);
	}
	.choice:hover {
		border-color: var(--text);
		background: var(--tint);
	}
	.choice:has(:checked) {
		border-color: var(--action);
		background: var(--tint);
	}
	.choice:has(:focus-visible) {
		outline: 2px solid var(--focus);
		outline-offset: 2px;
	}
	.choice input {
		position: relative;
		z-index: 1;
		grid-row: 1 / span 2;
		width: 1.25rem;
		height: 1.25rem;
		margin: 0;
		cursor: pointer;
	}
	.choice input:focus-visible {
		outline: none; /* The surrounding choice box carries the focus ring. */
	}
	.choice label {
		font-size: var(--step-0);
		line-height: 1.35;
		cursor: pointer;
	}
	.choice label::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.choice .hint {
		line-height: 1.35;
	}
	.check {
		display: flex;
		gap: var(--space-2);
		align-items: center;
		min-height: 1.75rem;
		font-weight: 400;
	}
	fieldset {
		min-width: 0;
	}
	fieldset > .hint {
		margin-top: var(--space-2);
	}
	details ul {
		padding-left: 1.2rem;
		color: var(--text-muted);
	}
	.fit {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-3);
		align-items: center;
	}
	.fit p {
		color: var(--success);
		font-weight: 600;
	}
	.fit.long p {
		color: var(--danger);
	}
</style>
