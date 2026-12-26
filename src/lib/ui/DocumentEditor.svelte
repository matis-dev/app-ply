<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { post, postForPdf } from '../api';
	import { buildCv } from '../documents/build-cv';
	import { cvWording, newDocuments, shortenRequest, toPage } from '../documents/edit';
	import type { Fit } from '../documents/fit';
	import { formatPeriod, labels } from '../documents/labels';
	import { measurePage } from '../documents/measure';
	import { documentTexts, factTexts, numberKeys, unknownNumbers } from '../documents/numbers';
	import { toImage } from '../documents/to-image';
	import { download } from '../download';
	import { errorMessages, fail, type ErrorCode, type Result } from '../errors';
	import { fileName } from '../format';
	import { m } from '#lib/paraglide/messages.js';
	import { askedItems } from '../posting-facts';
	import {
		cvLengths,
		cvReply,
		languages,
		letterReply,
		REQUEST_MAX,
		type ApplicationRecord,
		type Certificate,
		type CvContent,
		type CvFacts,
		type CvLength,
		type DocumentPageData,
		type Documents,
		type DocumentType,
		type Language,
		type LetterContent,
		type Settings
	} from '../schemas';
	import { getCertificateFiles, updateRecord } from '../storage/db';
	import { templateIds, type TemplateId } from '../templates';
	import ApplicationViews from './ApplicationViews.svelte';
	import { lengthNames } from './length-names';
	import LinesField from './LinesField.svelte';
	import { notify } from './notifications.svelte.ts';
	import NumberCheck from './NumberCheck.svelte';
	import PagePreview from './PagePreview.svelte';
	import PostingAsksFor from './PostingAsksFor.svelte';
	import Problem from './Problem.svelte';
	import { templateNames } from './template-names';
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
		/** What an application without documents starts with. */
		template: TemplateId;
		length: CvLength;
		certificates: Certificate[];
	};
	const SHORTEN_MAX = 2;
	const IMAGE_TYPES = ['png', 'jpeg'] as const;
	const languageNames = { de: m.language_de, en: m.language_en };
	let {
		title,
		type,
		record,
		settings,
		profile,
		facts,
		photo,
		template,
		length,
		certificates
	}: Props = $props();

	// svelte-ignore state_referenced_locally
	let documents = $state<Documents>({
		length: 'one',
		...(record.documents ?? newDocuments(record.analysis, template, length))
	});
	let interrupted = $state(documents.running);
	let controller = $state<AbortController>();
	/** Which text the run is for. */
	let writing = $state<DocumentType>();
	/**
	 * `kind` is the document it is about. Without one it is about both. `written` means that the text
	 * is there, and only making it shorter failed.
	 */
	type Failure = { code: ErrorCode; kind?: DocumentType; written?: boolean };
	let problem = $state<Failure>();
	let fileProblem = $state<Failure>();
	let heading = $state<HTMLElement>();
	let making = $state(false);
	let fit = $state.raw<Fit>({ linesTooMany: 0, scale: 1, pages: 1 });
	const linesTooMany = $derived(fit.linesTooMany);

	const letter = $derived(documents.letter[documents.language]);
	const cv = $derived(documents.cv[documents.language]);
	const version = $derived(type === 'letter' ? letter : cv);
	const otherType = $derived<DocumentType>(type === 'letter' ? 'cv' : 'letter');
	const page = $derived(toPage({ ...documents, type }, photo));
	const otherPage = $derived(toPage({ ...documents, type: otherType }, photo));
	let otherFit = $state.raw<{ page: DocumentPageData; fit: Fit }>();
	const measuredOther = $derived(
		otherPage && otherFit?.page === otherPage ? otherFit.fit : undefined
	);
	const busy = $derived(!!controller && writing === type);
	const waiting = $derived(!!controller && !busy);
	const fitMessage = $derived.by(() => {
		if (linesTooMany) return m.doc_too_long({ lines: linesTooMany });
		if (fit.pages > 1) return m.doc_pages({ pages: fit.pages });
		return fit.scale < 1 ? m.doc_fits_smaller() : m.doc_fits();
	});
	const otherLanguage = $derived<Language>(documents.language === 'de' ? 'en' : 'de');
	const reasonFor = (kind: DocumentType): string | undefined => {
		if (!documents[kind][documents.language]) {
			if (documents[kind][otherLanguage]) {
				const names = {
					language: languageNames[documents.language](),
					other: languageNames[otherLanguage]()
				};
				return kind === 'letter' ? m.doc_both_other_letter(names) : m.doc_both_other_cv(names);
			}
			return kind === 'letter' ? m.doc_both_no_letter() : m.doc_both_no_cv();
		}
		const measured = kind === type ? fit : measuredOther;
		if (measured?.linesTooMany)
			return kind === 'letter' ? m.doc_both_long_letter() : m.doc_both_long_cv();
	};
	const bothReasons = $derived.by(() => {
		if (waiting) return [m.doc_both_wait()];
		return (['letter', 'cv'] as const).map(reasonFor).filter((reason) => reason !== undefined);
	});
	const bothDisabled = $derived(
		making || waiting || !page || !otherPage || !measuredOther || bothReasons.length > 0
	);

	/** Until the owner chooses, all of them. Those that were removed since then are left out. */
	const chosen = $derived(
		certificates.map(({ id }) => id).filter((id) => documents.certificates?.includes(id) ?? true)
	);
	function choose(changed: string, checked: boolean) {
		documents.certificates = certificates
			.map(({ id }) => id)
			.filter((id) => (id === changed ? checked : chosen.includes(id)));
		void save();
	}

	$effect(() => {
		const target = otherPage;
		if (!target) return;
		let active = true;
		// `measurePage` calls `flushSync`, which Svelte ignores while effects run.
		void tick().then(async () => {
			if (!active) return;
			const result = await measurePage($state.snapshot(target));
			if (active && otherPage === target) otherFit = { page: target, fit: result };
		});
		return () => {
			active = false;
		};
	});
	const isElsewhere = (failure?: Failure) => !!failure?.kind && failure.kind !== type;
	const otherProblem = (failure?: Failure) =>
		failure?.written ? m.doc_other_long() : m.doc_other_failed();
	const originals = $derived(new Map(facts.jobs.map(({ id, bullets }) => [id, bullets])));
	const asks = $derived(askedItems(record.analysis));
	const knownNumbers = $derived(numberKeys([profile, ...factTexts(facts)]));
	const postingNumbers = $derived(numberKeys([record.postingText]));
	const numbers = $derived(
		page ? unknownNumbers(documentTexts(page), knownNumbers, postingNumbers) : []
	);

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

	/** Asks for one text. `before` is the text that a request is about. */
	async function askLetter(
		request: string | undefined,
		before: LetterContent | undefined,
		signal: AbortSignal
	) {
		const { name, title, contact } = facts;
		const text = before && {
			greeting: before.greeting,
			body: before.body,
			closing: before.closing
		};
		const { company, role, fit } = record.analysis;
		const { language } = documents;
		const reply = await post(
			'letter',
			{
				settings,
				profile,
				posting: record.postingText,
				language,
				analysis: { company, role, fit },
				revision: request && { text, request }
			},
			letterReply,
			signal
		);
		return reply.ok
			? ({ ok: true, data: { name, title, contact, ...reply.data } } as const)
			: reply;
	}
	async function askCv(
		request: string | undefined,
		before: CvContent | undefined,
		signal: AbortSignal
	) {
		const { language, length = 'one' } = documents;
		const reply = await post(
			'cv',
			{
				settings,
				profile,
				posting: record.postingText,
				language,
				length,
				jobs: facts.jobs,
				skills: facts.skills,
				revision: request && { text: before && cvWording(before), request }
			},
			cvReply,
			signal
		);
		return reply.ok ? ({ ok: true, data: buildCv(facts, reply.data, language) } as const) : reply;
	}

	/**
	 * Writes one text and measures it. While it is too long for one page, it is shortened, up to
	 * `SHORTEN_MAX` times. If that is not enough, the page says so and stays blocked. If it fails,
	 * the text is kept as it is, and `stopped` says why.
	 */
	async function askUntilItFits<T extends LetterContent | CvContent>(
		ask: (
			request: string | undefined,
			before: T | undefined,
			signal: AbortSignal
		) => Promise<Result<T>>,
		toDocuments: (current: T) => Partial<Documents>,
		{
			kind,
			request,
			before,
			signal
		}: { kind: DocumentType; request?: string; before?: T; signal: AbortSignal }
	): Promise<Result<T> & { stopped?: ErrorCode }> {
		let reply = await ask(request, before, signal);
		for (let round = 0; reply.ok && round < SHORTEN_MAX; round++) {
			const written = { ...$state.snapshot(documents), ...toDocuments(reply.data), type: kind };
			const { linesTooMany } = await measurePage(toPage(written, photo)!);
			if (signal.aborted) return fail('cancelled');
			if (!linesTooMany) break;
			notify(m.doc_shortening());
			const shorter = await ask(shortenRequest(linesTooMany, written), reply.data, signal);
			if (!shorter.ok && shorter.code !== 'cancelled') return { ...reply, stopped: shorter.code };
			reply = shorter;
		}
		return reply;
	}

	/** Puts the new text in place. The text before it stays as the undo step. */
	async function replace(kind: DocumentType, request: string | undefined, signal: AbortSignal) {
		const { language } = documents;
		if (kind === 'letter') {
			const before = $state.snapshot(letter?.current);
			const reply = await askUntilItFits<LetterContent>(
				askLetter,
				(current) => ({ letter: { [language]: { current, request: '' } } }),
				{ kind, request, before, signal }
			);
			if (!reply.ok) return reply;
			const next = { current: reply.data, previous: before, request: '' };
			const { stopped } = reply;
			return { ok: true, stopped, data: () => (documents.letter[language] = next) } as const;
		}
		const before = $state.snapshot(cv?.current);
		const reply = await askUntilItFits<CvContent>(
			askCv,
			(current) => ({ cv: { [language]: { current, request: '' } } }),
			{ kind, request, before, signal }
		);
		if (!reply.ok) return reply;
		const next = { current: reply.data, previous: before, request: '' };
		const { stopped } = reply;
		return { ok: true, stopped, data: () => (documents.cv[language] = next) } as const;
	}

	async function write(request?: string) {
		const run = (controller = new AbortController());
		const kind = (writing = type);
		problem = undefined;
		interrupted = false;
		documents.running = true;
		notify(m.doc_running());
		await save();
		const reply = await replace(kind, request, run.signal);
		// The page was left: the record stays marked as running, so coming back says so.
		if (controller !== run) return;
		controller = undefined;
		documents.running = false;
		if (reply.ok) {
			reply.data();
			if (reply.stopped) problem = { code: reply.stopped, kind, written: true };
			else notify(m.doc_done());
		} else problem = { code: reply.code, kind };
		if (isElsewhere(problem))
			notify(problem?.code === 'cancelled' ? m.error_cancelled() : otherProblem(problem));
		await save();
		await invalidate('app-ply:records');
	}

	async function undo() {
		if (!version?.previous) return;
		version.current = version.previous;
		version.previous = undefined;
		notify(m.doc_undone());
		await save();
		await invalidate('app-ply:records');
	}

	/** Reads the certificates first, so nothing is printed when one of them is missing. */
	async function print(pages: DocumentPageData[], ids: string[]): Promise<Result<Blob>> {
		if (!ids.length) return postForPdf(pages);
		try {
			const files = await getCertificateFiles(ids);
			if (!files) return fail('certificates-not-joined');
			const pdf = await postForPdf(pages);
			if (!pdf.ok) return pdf;
			const { joinCertificates } = await import('../pdf/certificates');
			return await joinCertificates(pdf.data, files);
		} catch {
			return fail('storage');
		}
	}

	async function saveFile(
		pages: DocumentPageData[],
		label: string,
		format: 'pdf' | 'png' | 'jpeg' = 'pdf',
		certificateIds: string[] = []
	) {
		// The other document can be opened while the file is made, so everything is read first.
		const kind = type;
		const parts = [pages[0].content.name, label, record.analysis.company.name];
		making = true;
		fileProblem = undefined;
		notify(m.doc_making());
		const pdf = await print(pages, certificateIds);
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
	function saveSingle(format: 'pdf' | 'png' | 'jpeg') {
		if (!page) return;
		void saveFile([{ ...page, scale: fit.scale }], labels[page.language][page.type], format);
	}
	function saveBoth() {
		if (!page || !otherPage || !measuredOther) return;
		const pages =
			type === 'letter'
				? [
						{ ...page, scale: fit.scale },
						{ ...otherPage, scale: measuredOther.scale }
					]
				: [
						{ ...otherPage, scale: measuredOther.scale },
						{ ...page, scale: fit.scale }
					];
		void saveFile(pages, labels[page.language].application, 'pdf', chosen);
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
			<p class="notice bad">{otherProblem(problem)}</p>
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
						{fitMessage}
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
						onclick={() => saveSingle('pdf')}
					>
						{making ? m.doc_making() : m.doc_pdf()}
					</button>
					{#each IMAGE_TYPES as format (format)}
						<button
							type="button"
							disabled={!!linesTooMany || making}
							aria-describedby="fit"
							onclick={() => saveSingle(format)}
						>
							{format.toUpperCase()}
						</button>
					{/each}
				</div>
				{#if certificates.length}
					<fieldset class="certificates">
						<legend>{m.doc_certificates()}</legend>
						{#each certificates as { id, name, pages } (id)}
							<label class="check">
								<input
									type="checkbox"
									checked={chosen.includes(id)}
									onchange={(event) => choose(id, event.currentTarget.checked)}
								/>
								<span>{name} <span class="hint">{m.doc_pages({ pages })}</span></span>
							</label>
						{/each}
					</fieldset>
				{/if}
				<div class="row">
					<button
						type="button"
						disabled={bothDisabled}
						aria-describedby={bothReasons.length ? 'both-hint' : undefined}
						onclick={saveBoth}
					>
						{m.doc_both()}
					</button>
					{#if bothReasons.length}
						<p class="hint" id="both-hint">{bothReasons.join(' ')}</p>
					{/if}
				</div>
			</div>
			{#if fileProblem && !isElsewhere(fileProblem)}<Problem code={fileProblem.code} />{/if}
			<!-- Another text starts fresh. Otherwise the numbers of the one before stay for a moment. -->
			{#key version?.current}
				<NumberCheck items={numbers} />
			{/key}
			<PagePreview {page} onfit={(result: Fit) => (fit = result)} />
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
	{#if type === 'letter'}<PostingAsksFor items={asks} note={m.asks_by_hand()} />{/if}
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
	{#if type === 'cv'}
		<fieldset disabled={!!controller} aria-describedby="length-hint">
			<legend>{m.doc_length()}</legend>
			<div class="segments">
				{#each cvLengths as length (length)}
					<label>
						<input type="radio" name="length" value={length} bind:group={documents.length} />
						{lengthNames[length]()}
					</label>
				{/each}
			</div>
			<p class="hint" id="length-hint">
				{documents.length === 'one' ? m.doc_length_one_hint() : m.doc_length_more_hint()}
			</p>
		</fieldset>
	{/if}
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
				<label for="template-{template}">{templateNames[template].name()}</label>
				<span class="hint" id="template-{template}-hint">{templateNames[template].hint()}</span>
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
	fieldset {
		min-width: 0;
	}
	fieldset > .hint {
		margin-top: var(--space-2);
	}
	.certificates {
		margin-top: var(--space-3);
		overflow-wrap: anywhere;
	}
	.certificates .check {
		align-items: baseline;
	}
	.certificates .check > span {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--space-3);
		align-items: baseline;
		min-width: 0;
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
