<script lang="ts">
	import { onDestroy } from 'svelte';
	import { resolve } from '$app/paths';
	import { post, postForPdf } from '../api';
	import { buildCv } from '../documents/build-cv';
	import { cvWording, newDocuments, shortenRequest, toPage } from '../documents/edit';
	import { formatPeriod, labels } from '../documents/labels';
	import { toImage } from '../documents/to-image';
	import { download } from '../download';
	import { fail, type ErrorCode } from '../errors';
	import { fileName } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import {
		cvReply,
		letterReply,
		REQUEST_MAX,
		type ApplicationRecord,
		type CvFacts,
		type Documents,
		type Settings
	} from '../schemas';
	import { updateRecord } from '../storage/db';
	import LinesField from './LinesField.svelte';
	import { notify } from './notifications.svelte.ts';
	import PagePreview from './PagePreview.svelte';
	import Problem from './Problem.svelte';
	import Sheet from './Sheet.svelte';
	import TextField from './TextField.svelte';

	type Props = {
		record: ApplicationRecord;
		settings: Settings;
		profile: string;
		facts: CvFacts;
		photo?: string;
	};
	const IMAGE_TYPES = ['png', 'jpeg'] as const;
	let { record, settings, profile, facts, photo }: Props = $props();

	// svelte-ignore state_referenced_locally
	let documents = $state<Documents>(record.documents ?? newDocuments(record.analysis));
	let interrupted = $state(documents.running);
	let controller = $state<AbortController>();
	let problem = $state<ErrorCode>();
	let fileProblem = $state<ErrorCode>();
	let making = $state(false);
	let linesTooMany = $state(0);

	const letter = $derived(documents.letter[documents.language]);
	const cv = $derived(documents.cv[documents.language]);
	const version = $derived(documents.type === 'letter' ? letter : cv);
	const page = $derived(toPage(documents, photo));
	const originals = $derived(new Map(facts.jobs.map(({ id, bullets }) => [id, bullets])));

	async function save() {
		try {
			const stored = await updateRecord(record.id, { documents: $state.snapshot(documents) });
			if (!stored) problem = 'storage';
		} catch {
			problem = 'storage';
		}
	}

	/** Asks for one text and puts it in place. The text before it stays as the undo step. */
	async function ask(request: string | undefined, signal: AbortSignal) {
		const { type, language } = documents;
		const base = { settings, profile, posting: record.postingText, language };
		if (type === 'letter') {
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
		problem = undefined;
		interrupted = false;
		documents.running = true;
		notify(m.doc_running());
		await save();
		const reply = await ask(request, run.signal);
		// The page was left: the record stays marked as running, so coming back says so.
		if (controller !== run) return;
		controller = undefined;
		documents.running = false;
		if (reply.ok) {
			reply.data();
			notify(m.doc_done());
		} else problem = reply.code;
		await save();
	}

	async function undo() {
		if (!version?.previous) return;
		version.current = version.previous;
		version.previous = undefined;
		notify(m.doc_undone());
		await save();
	}

	async function saveFile(type: 'pdf' | 'png' | 'jpeg') {
		if (!page) return;
		making = true;
		fileProblem = undefined;
		notify(m.doc_making());
		const pdf = await postForPdf(page);
		const file = pdf.ok && type !== 'pdf' ? await asImage(pdf.data, type) : pdf;
		making = false;
		if (!file.ok) {
			fileProblem = file.code;
			return;
		}
		const parts = [
			page.content.name,
			labels[page.language][page.type],
			record.analysis.company.name
		];
		download(file.data, fileName(parts, type === 'jpeg' ? 'jpg' : type));
		notify(m.doc_downloaded());
	}
	async function asImage(pdf: Blob, type: 'png' | 'jpeg') {
		try {
			const { getDocument } = await import('../pdf/pdfjs');
			return await toImage(pdf, type, getDocument);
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

<div class="panes">
	<form class="stack" oninput={save} onchange={save} onsubmit={(event) => event.preventDefault()}>
		<div class="choices">
			<fieldset disabled={!!controller}>
				<legend>{m.doc_type()}</legend>
				<label>
					<input
						type="radio"
						name="document"
						value="letter"
						bind:group={documents.type}
					/>{m.doc_letter()}
				</label>
				<label>
					<input type="radio" name="document" value="cv" bind:group={documents.type} />{m.doc_cv()}
				</label>
			</fieldset>
			<fieldset disabled={!!controller}>
				<legend>{m.doc_language()}</legend>
				<label>
					<input
						type="radio"
						name="language"
						value="de"
						bind:group={documents.language}
					/>{m.language_de()}
				</label>
				<label>
					<input
						type="radio"
						name="language"
						value="en"
						bind:group={documents.language}
					/>{m.language_en()}
				</label>
			</fieldset>
			<fieldset aria-describedby="template-hint">
				<legend>{m.doc_template()}</legend>
				<label>
					<input
						type="radio"
						name="template"
						value="styled"
						bind:group={documents.template}
					/>{m.template_styled()}
				</label>
				<label>
					<input
						type="radio"
						name="template"
						value="plain"
						bind:group={documents.template}
					/>{m.template_plain()}
				</label>
			</fieldset>
		</div>
		<p class="hint" id="template-hint">{m.doc_template_hint()}</p>
		{#if photo}
			<label class="check">
				<input type="checkbox" bind:checked={documents.photo[documents.type]} />{m.doc_photo()}
			</label>
		{:else}
			<p class="hint">
				{m.doc_photo_none()} <a href={resolve('/profile/cv')}>{m.cv_link()}</a>
			</p>
		{/if}

		{#if interrupted}<p class="notice">{m.doc_interrupted()}</p>{/if}
		<div class="row">
			<button
				type="button"
				class={{ primary: !version }}
				disabled={!!controller}
				onclick={() => write()}
			>
				{version
					? m.doc_again()
					: documents.type === 'letter'
						? m.doc_write_letter()
						: m.doc_write_cv()}
			</button>
			{#if version?.previous}
				<button type="button" disabled={!!controller} onclick={undo}>{m.doc_undo()}</button>
			{/if}
			{#if controller}
				<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
			{/if}
		</div>
		{#if problem}<Problem code={problem} />{/if}

		{#if version}
			<fieldset class="stack" disabled={!!controller}>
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
						disabled={!version.request.trim()}
						onclick={() => write(version.request)}
					>
						{m.doc_revise()}
					</button>
				</div>
			</fieldset>
		{/if}

		{#if documents.type === 'letter' && letter}
			<fieldset class="stack" disabled={!!controller}>
				<legend class="visually-hidden">{m.doc_letter()}</legend>
				<TextField label={m.doc_greeting()} bind:value={letter.current.greeting} />
				<TextField
					label={m.doc_body()}
					rows={16}
					maxlength={6000}
					bind:value={letter.current.body}
				/>
				<p class="hint">{m.doc_body_hint()}</p>
				<TextField label={m.doc_closing()} bind:value={letter.current.closing} />
			</fieldset>
		{:else if documents.type === 'cv' && cv}
			<fieldset class="stack" disabled={!!controller}>
				<legend class="visually-hidden">{m.doc_cv()}</legend>
				<p class="hint">
					{m.cv_facts_fixed()} <a href={resolve('/profile/cv')}>{m.cv_link()}</a>
				</p>
				<TextField
					label={m.cv_summary()}
					rows={5}
					maxlength={3000}
					bind:value={cv.current.summary}
				/>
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

	<div class="stack result">
		{#if controller}
			<Sheet title={m.doc_running()} busy>
				<div class="progress"></div>
				<p>{m.doc_running_hint()}</p>
			</Sheet>
		{:else if page}
			<div class={['fit', { long: linesTooMany }]}>
				<p id="fit">
					{linesTooMany ? m.doc_too_long({ lines: linesTooMany }) : m.doc_fits()}
				</p>
				{#if linesTooMany}
					<button type="button" onclick={() => write(shortenRequest(linesTooMany))}>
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
				{#each IMAGE_TYPES as type (type)}
					<button
						type="button"
						disabled={!!linesTooMany || making}
						aria-describedby="fit"
						onclick={() => saveFile(type)}
					>
						{type.toUpperCase()}
					</button>
				{/each}
			</div>
			{#if fileProblem}<Problem code={fileProblem} />{/if}
			<PagePreview {page} onfit={(lines: number) => (linesTooMany = lines)} />
		{:else}
			<Sheet title={documents.type === 'letter' ? m.doc_empty_letter() : m.doc_empty_cv()}>
				<p>{m.doc_empty_hint()}</p>
			</Sheet>
		{/if}
	</div>
</div>

<style>
	/* The page stays in view while a long text is edited beside it. */
	@media (min-width: 62rem) {
		.result {
			position: sticky;
			top: 0;
			max-height: 100vh;
			overflow-y: auto;
			padding: var(--space-2) var(--space-2) var(--space-4);
			margin: calc(-1 * var(--space-2));
		}
	}
	.choices {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(9rem, 1fr));
		gap: var(--space-4);
	}
	.choices label,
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
	fieldset fieldset legend {
		margin-bottom: var(--space-2);
	}
	summary {
		min-height: 1.5rem;
		font-weight: 600;
		cursor: pointer;
	}
	details ul {
		padding-left: 1.2rem;
		color: var(--text-muted);
	}
	.notice {
		padding: var(--space-3) var(--space-4);
		border: 1px solid var(--warning);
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
