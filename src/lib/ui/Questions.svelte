<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { resolve } from '$app/paths';
	import { post } from '../api';
	import { factTexts, numberKeys } from '../documents/numbers';
	import { errorMessages, type ErrorCode } from '../errors';
	import { m } from '#lib/paraglide/messages.js';
	import { addQuestions, changeQuestion, endRun, noQuestions, removeQuestion } from '../questions';
	import {
		answerReply,
		questionsReply,
		SECTION_MAX,
		type ApplicationRecord,
		type CvFacts,
		type Question,
		type Settings
	} from '../schemas';
	import { updateRecord } from '../storage/db';
	import ApplicationViews from './ApplicationViews.svelte';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';
	import QuestionAnswer from './QuestionAnswer.svelte';
	import TextField from './TextField.svelte';

	type Props = {
		title: string;
		record: ApplicationRecord;
		settings: Settings;
		profile?: string;
		facts?: CvFacts;
	};
	let { title, record, settings, profile, facts }: Props = $props();

	/** What a run is for: the pasted form, or the question with this id. */
	const FORM = 'form';
	// Owned here, so that a reload of the data does not overwrite text that failed to save.
	// svelte-ignore state_referenced_locally
	const saved = record.questions ?? noQuestions;
	let pasted = $state(saved.pasted);
	let list = $state(saved.list);
	let interrupted = $state(saved.running);
	/** One question is open at a time, so that there is one main button. */
	let open = $state(firstOpen(saved.list));
	let controller = $state<AbortController>();
	let target = $state<string>();
	/** `quiet` while the owner is busy elsewhere on the page: then it does not take the focus. */
	let problem = $state<{ code: ErrorCode; target: string; quiet: boolean }>();
	let notice = $state('');
	let pasteFailed = $state(false);
	let latestPaste = 0;
	let removing = $state<Question>();
	let dialog = $state<HTMLDialogElement>();
	let heading = $state<HTMLElement>();

	const reading = $derived(!!controller && target === FORM);
	const profileTexts = $derived([profile ?? '', ...(facts ? factTexts(facts) : [])]);
	const postingNumbers = $derived(numberKeys([record.postingText]));
	const numberOf = (id: string) => list.findIndex((question) => question.id === id) + 1;
	const analysis = $derived.by(() => {
		const { company, role, fit } = record.analysis;
		return { company, role, fit };
	});

	function firstOpen(questions: Question[]) {
		const first = questions.find(({ recommended }) => recommended);
		return (first ?? (questions.length === 1 ? questions[0] : undefined))?.id;
	}

	async function savePasted() {
		const token = ++latestPaste;
		const text = pasted;
		const stored = await updateRecord(record.id, ({ questions = noQuestions }) => ({
			questions: { ...questions, pasted: text }
		})).catch(() => undefined);
		if (token === latestPaste) pasteFailed = !stored;
	}

	const saveQuestion = (id: string, change: Partial<Question>) =>
		updateRecord(record.id, (stored) => changeQuestion(stored, id, change)).then(
			(stored) => !!stored,
			() => false
		);

	/** Marks the application first. If the page is closed mid-run, a return visit can say so. */
	async function begin(what: string, message: string) {
		const run = (controller = new AbortController());
		target = what;
		problem = undefined;
		interrupted = false;
		notice = '';
		notify(message);
		const marked = await updateRecord(record.id, ({ questions = noQuestions }) => ({
			questions: { ...questions, running: true }
		})).catch(() => undefined);
		if (controller !== run) return;
		if (marked) return run;
		end('storage');
	}

	/** Returns whether the focus may move: not while the owner types somewhere else. */
	function end(code?: ErrorCode) {
		const active = document.activeElement;
		const free = !active || active === document.body || !!active.closest('[data-run]');
		if (code && target) {
			problem = { code, target, quiet: !free };
			if (!free) notify(errorMessages[code]());
		}
		controller = undefined;
		target = undefined;
		return free;
	}

	async function stop(run: AbortController, code: ErrorCode) {
		await updateRecord(record.id, (stored) => endRun(stored)).catch(() => undefined);
		if (controller === run) end(code);
	}

	async function focusOn(id: string) {
		await tick();
		document.getElementById(id)?.focus();
	}

	async function read() {
		const run = await begin(FORM, m.questions_reading());
		if (!run) return;
		const reply = await post(
			'questions',
			{ settings, profile, analysis, section: pasted },
			questionsReply,
			run.signal
		);
		// The page was left: the application stays marked as running, so coming back says so.
		if (controller !== run) return;
		if (!reply.ok) return stop(run, reply.code);
		const found = reply.data.questions.length;
		let result: ReturnType<typeof addQuestions> | undefined;
		const stored = await updateRecord(record.id, (current) => {
			const { questions } = endRun(current);
			result = addQuestions(questions.list, reply.data);
			const keep = !found || result.leftOut;
			return {
				questions: { ...questions, list: result.list, pasted: keep ? questions.pasted : '' }
			};
		}).catch(() => undefined);
		if (controller !== run) return;
		const free = end(stored ? undefined : 'storage');
		if (!stored?.questions || !result) return;
		const { added, leftOut } = result;
		pasted = stored.questions.pasted;
		list.push(...added);
		open = firstOpen(added) ?? open;
		if (!found) notice = m.questions_none();
		else if (leftOut) notice = m.questions_left_out({ count: leftOut });
		else if (!added.length) notice = m.questions_known();
		notify(notice || m.questions_found({ count: added.length }));
		if (free && added.length) await focusOn(`question-${added[0].id}`);
	}

	async function write(id: string, request?: string) {
		const question = list.find((item) => item.id === id);
		if (!question) return;
		const { text, limit, shared, experience, details } = $state.snapshot(question);
		const before = question.answer?.current;
		const run = await begin(id, m.doc_running());
		if (!run) return;
		const reply = await post(
			'answer',
			{
				settings,
				profile,
				posting: record.postingText,
				analysis,
				question: { text, limit, shared, experience },
				details,
				revision: before && request ? { text: before, request } : undefined
			},
			answerReply,
			run.signal
		);
		if (controller !== run) return;
		if (!reply.ok) return stop(run, reply.code);
		const answer = { current: reply.data.answer, previous: before, request: '' };
		// Shown before it is saved, so that a full disk does not cost the text.
		question.answer = answer;
		const stored = await updateRecord(record.id, (current) =>
			endRun(current, id, { answer })
		).catch(() => undefined);
		if (controller !== run) return;
		const free = end(stored ? undefined : 'storage');
		if (!stored) return;
		if (!stored.questions?.list.some((item) => item.id === id)) {
			list = list.filter((item) => item.id !== id);
			notify(m.questions_removed_elsewhere());
			if (free) heading?.focus();
			return;
		}
		notify(m.answer_done());
		if (free && open === id) await focusOn(`answer-${id}`);
	}

	/** Asks only when there is something to lose. */
	function requestRemove(question: Question) {
		if (!question.details.trim() && !question.answer) return void remove(question.id);
		removing = question;
		dialog?.showModal();
	}

	async function remove(id: string) {
		dialog?.close();
		problem = undefined;
		const index = numberOf(id) - 1;
		const stored = await updateRecord(record.id, (current) => removeQuestion(current, id)).catch(
			() => undefined
		);
		if (!stored) {
			problem = { code: 'storage', target: id, quiet: false };
			return;
		}
		list = list.filter((question) => question.id !== id);
		notify(m.questions_removed());
		// The button that was pressed is gone, so the focus goes to what took its place.
		const next = list[Math.min(index, list.length - 1)] as Question | undefined;
		if (next) await focusOn(`question-${next.id}`);
		else heading?.focus();
	}

	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

{#snippet form()}
	<section class="group" aria-busy={reading}>
		{#if list.length}<h2>{m.questions_more()}</h2>{/if}
		<div>
			<fieldset disabled={reading}>
				<TextField
					label={m.questions_paste()}
					rows={list.length ? 4 : 10}
					maxlength={SECTION_MAX}
					hint={m.questions_paste_hint()}
					bind:value={pasted}
					oninput={savePasted}
				/>
			</fieldset>
			<div role="alert">
				{#if pasteFailed}<p class="notice bad">{m.questions_not_saved()}</p>{/if}
			</div>
		</div>
		<div class="row" data-run>
			<button
				type="button"
				class={{ primary: !list.length }}
				disabled={!profile || !pasted.trim() || !!controller}
				aria-describedby={controller && !reading ? 'read-hint' : undefined}
				onclick={read}
			>
				{m.questions_read()}
			</button>
			{#if reading}
				<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
			{:else if controller}
				<p class="hint" id="read-hint">{m.answer_wait()}</p>
			{/if}
		</div>
		{#if reading}
			<div class="progress"></div>
			<p>{m.questions_reading()}</p>
			<p class="hint">{m.questions_running_hint()}</p>
		{/if}
		{#if notice}<p class="notice careful">{notice}</p>{/if}
		{#if problem?.target === FORM}<Problem code={problem.code} quiet={problem.quiet} />{/if}
	</section>
{/snippet}

<div class="pane wide">
	<div class="stack content">
		<ApplicationViews id={record.id} current="questions" />
		<div class="group">
			<h1 tabindex="-1" bind:this={heading}>{title}</h1>
			<p class="lead">{m.questions_intro()}</p>
		</div>
		{#if !profile}
			<div class="notice careful group">
				<p>{m.questions_no_profile()}</p>
				<a href={resolve('/profile/[[section=profileSection]]', { section: 'text' })}>
					{m.analyse_no_profile_link()}
				</a>
			</div>
		{/if}
		{#if interrupted}<p class="notice careful">{m.questions_interrupted()}</p>{/if}
		{#if !list.length}{@render form()}{/if}
		{#if list.length}<ol>
				{#each list as question, index (question.id)}
					<li>
						<QuestionAnswer
							bind:question={list[index]}
							number={index + 1}
							open={open === question.id}
							hasProfile={!!profile}
							busy={!!controller && target === question.id}
							waiting={!!controller && target !== question.id}
							{profileTexts}
							{postingNumbers}
							ontoggle={() => (open = open === question.id ? undefined : question.id)}
							onsave={(change: Partial<Question>) => saveQuestion(question.id, change)}
							onwrite={(request?: string) => void write(question.id, request)}
							oncancel={() => controller?.abort()}
							onremove={() => requestRemove(question)}
						/>
						{#if problem?.target === question.id}
							<Problem code={problem.code} quiet={problem.quiet} />
						{/if}
					</li>
				{/each}
			</ol>
			{@render form()}{/if}
	</div>
</div>

<dialog bind:this={dialog} aria-labelledby="remove-title">
	{#if removing}
		{const { id } = $derived(removing)}
		<div class="stack">
			<h2 id="remove-title">{m.questions_remove_title({ number: numberOf(id) })}</h2>
			<p>{m.questions_remove_text()}</p>
			<div class="row">
				<button type="button" onclick={() => dialog?.close()}>{m.questions_keep()}</button>
				<button type="button" class="danger" onclick={() => remove(id)}>
					{m.questions_remove({ number: numberOf(id) })}
				</button>
			</div>
		</div>
	{/if}
</dialog>

<style>
	/* structure: one ruled column of questions, one open at a time · palette: bordeaux/register · type: Source Serif 4/IBM Plex Sans · signature: none of its own */
	.content {
		max-width: 46rem;
		overflow-wrap: anywhere;
	}
	h2 {
		font-size: var(--step-2);
	}
	ol {
		list-style: none;
	}
	li {
		display: grid;
		gap: var(--space-4);
		padding-block: var(--space-5);
		border-top: 1px solid var(--border);
	}
	li:last-child {
		border-bottom: 1px solid var(--border);
	}
	[role='alert'] p {
		margin-top: var(--space-2);
	}
</style>
