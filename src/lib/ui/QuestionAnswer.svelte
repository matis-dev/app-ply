<script lang="ts">
	import { numberKeys, unknownNumbers } from '../documents/numbers';
	import { m } from '#lib/paraglide/messages.js';
	import { canWrite, countText } from '../questions';
	import { ANSWER_MAX, DETAILS_MAX, REQUEST_MAX, type Question, type Support } from '../schemas';
	import { notify } from './notifications.svelte.ts';
	import NumberCheck from './NumberCheck.svelte';
	import TextField from './TextField.svelte';

	type Props = {
		question: Question;
		number: number;
		open: boolean;
		hasProfile: boolean;
		/** This answer is being written. */
		busy: boolean;
		/** Something else is running. */
		waiting: boolean;
		/** What the numbers of an answer are compared with, besides the notes. */
		profileTexts: string[];
		postingNumbers: ReadonlySet<string>;
		ontoggle: () => void;
		/** Tells whether it was saved. */
		onsave: (change: Partial<Question>) => Promise<boolean>;
		onwrite: (request?: string) => void;
		oncancel: () => void;
		onremove: () => void;
	};
	let {
		question = $bindable(),
		number,
		open,
		hasProfile,
		busy,
		waiting,
		profileTexts,
		postingNumbers,
		ontoggle,
		onsave,
		onwrite,
		oncancel,
		onremove
	}: Props = $props();

	const supportNames: Record<Support, () => string> = {
		good: m.questions_support_good,
		partial: m.questions_support_partial,
		none: m.questions_support_none,
		yours: m.questions_support_yours
	};
	const uid = $props.id();
	const answer = $derived(question.answer);
	const count = $derived(countText(answer?.current ?? ''));
	const ready = $derived(canWrite(question));
	const blocked = $derived(!hasProfile || !ready || busy || waiting);
	const reason = $derived.by(() => {
		if (waiting) return m.answer_wait();
		return ready ? undefined : m.answer_needs_notes();
	});
	const numbers = $derived(
		answer
			? unknownNumbers(
					[answer.current],
					numberKeys([...profileTexts, question.details]),
					postingNumbers
				)
			: []
	);

	let failed = $state(false);
	let latest = 0;

	async function save(change: Partial<Question>) {
		const token = ++latest;
		const saved = await onsave(change);
		if (token === latest) failed = !saved;
	}
	const saveAnswer = () => save({ answer: $state.snapshot(question.answer) });

	async function undo() {
		if (!answer?.previous) return;
		question.answer = { ...answer, current: answer.previous, previous: undefined };
		await saveAnswer();
		if (!failed) notify(m.doc_undone());
		// The button that was pressed is gone, so the focus goes to what changed.
		document.getElementById(`answer-${question.id}`)?.focus();
	}

	async function copy() {
		try {
			await navigator.clipboard.writeText(question.answer?.current ?? '');
			notify(m.copied());
		} catch {
			notify(m.answer_not_copied());
		}
	}
</script>

<article class="group" aria-labelledby="question-{question.id}" aria-busy={busy}>
	<div class="row title">
		<h2 id="question-{question.id}" tabindex="-1">{m.questions_number({ number })}</h2>
		{#if question.recommended}<strong>{m.questions_recommended()}</strong>{/if}
	</div>
	<p class="text" id="{uid}-text">{question.text}</p>
	{#if question.shared}
		<p class="hint">{m.questions_shared({ rule: question.shared })}</p>
	{/if}
	{#if question.limit}<p class="hint">{m.questions_limit({ rule: question.limit })}</p>{/if}
	<p>{supportNames[question.support]()}</p>
	<div>
		<div class="row">
			{#if question.support !== 'yours'}
				<button
					type="button"
					aria-expanded={open}
					aria-controls="{uid}-work"
					aria-describedby="{uid}-text"
					onclick={ontoggle}
				>
					{m.questions_open({ number })}
				</button>
			{/if}
			<button type="button" disabled={busy} onclick={onremove}>
				{m.questions_remove({ number })}
			</button>
		</div>
		<div role="alert">
			{#if failed}<p class="notice bad">{m.questions_not_saved()}</p>{/if}
		</div>
	</div>
	{#if busy}
		<div class="group" data-run>
			<div class="progress"></div>
			<p>{m.doc_running()}</p>
			<p class="hint">{m.questions_running_hint()}</p>
			<div class="row"><button type="button" onclick={oncancel}>{m.cancel()}</button></div>
		</div>
	{/if}

	{#if question.support !== 'yours'}
		<div class="stack work" id="{uid}-work" hidden={!open}>
			{#if question.experience}
				<section class="group">
					<h3>{m.answer_experience()}</h3>
					<p>{question.experience}</p>
				</section>
			{/if}
			{#if question.asks.length}
				<section class="group">
					<h3>{m.answer_asks()}</h3>
					<ul>
						{#each question.asks as ask, index (index)}<li>{ask}</li>{/each}
					</ul>
				</section>
			{/if}
			<fieldset disabled={busy}>
				<TextField
					label={m.answer_details()}
					rows={6}
					maxlength={DETAILS_MAX}
					hint={m.answer_details_hint()}
					bind:value={question.details}
					oninput={() => void save({ details: question.details })}
				/>
			</fieldset>
			<div class="row" data-run>
				<button
					type="button"
					class={{ primary: !answer }}
					disabled={blocked}
					aria-describedby={reason ? `${uid}-reason` : undefined}
					onclick={() => onwrite()}
				>
					{answer ? m.doc_again() : m.answer_write()}
				</button>
				{#if answer?.previous}
					<button type="button" disabled={busy || waiting} onclick={undo}>{m.doc_undo()}</button>
				{/if}
				{#if reason}<p class="hint" id="{uid}-reason">{reason}</p>{/if}
			</div>
			{#if question.answer}
				<fieldset class="stack" disabled={busy}>
					<legend class="visually-hidden">{m.answer_text()}</legend>
					<div class="field">
						<label for="answer-{question.id}">{m.answer_text()}</label>
						<textarea
							id="answer-{question.id}"
							rows="14"
							maxlength={ANSWER_MAX}
							aria-describedby="{uid}-count {uid}-check"
							bind:value={question.answer.current}
							oninput={saveAnswer}></textarea>
						<p class="hint" id="{uid}-count">{m.answer_count(count)}</p>
						<p class="hint" id="{uid}-check">{m.answer_check()}</p>
					</div>
					<div class="row">
						<button type="button" class="primary" onclick={copy}>{m.answer_copy()}</button>
					</div>
					<!-- Another text starts fresh. Otherwise the numbers of the one before stay for a moment. -->
					{#key question.answer}
						<NumberCheck items={numbers} hint={m.numbers_hint_answer()} />
					{/key}
					<div class="field">
						<label for="{uid}-request">{m.doc_request()}</label>
						<textarea
							id="{uid}-request"
							rows="3"
							maxlength={REQUEST_MAX}
							aria-describedby="{uid}-request-hint"
							bind:value={question.answer.request}
							oninput={saveAnswer}></textarea>
						<p class="hint" id="{uid}-request-hint">{m.answer_request_hint()}</p>
					</div>
					<div class="row" data-run>
						<button
							type="button"
							disabled={!question.answer.request.trim() || !question.answer.current || blocked}
							onclick={() => onwrite(question.answer?.request)}
						>
							{m.doc_revise()}
						</button>
					</div>
				</fieldset>
			{/if}
		</div>
	{/if}
</article>

<style>
	h2 {
		font-size: var(--step-2);
	}
	h3 {
		font: 600 var(--step-1) / 1.3 var(--font-body);
	}
	.title strong {
		color: var(--action);
	}
	.text {
		max-width: 68ch;
		white-space: pre-line;
	}
	.work {
		margin-top: var(--space-4);
	}
	fieldset {
		min-width: 0;
	}
	ul {
		display: grid;
		gap: var(--space-1);
		padding-left: 1.2rem;
		list-style: disc;
	}
	[role='alert'] p {
		margin-top: var(--space-2);
	}
</style>
