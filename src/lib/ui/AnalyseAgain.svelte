<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { invalidate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import {
		analysedOn,
		analyse as runAnalysis,
		isOutdated,
		replaceAnalysis,
		restoreAnalysis
	} from '../analyse';
	import { errorMessages, type ErrorCode } from '../errors';
	import { formatDate } from '../format';
	import { documentsReady } from '../next-step';
	import { m } from '#lib/paraglide/messages.js';
	import type { ApplicationRecord, Profile, Settings } from '../schemas';
	import { getLookUpCompany, getProfile, updateRecord } from '../storage/db';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	type Props = {
		record: ApplicationRecord;
		profile?: Profile;
		settings?: Settings;
		lookUpCompany: boolean;
	};
	let { record, profile, settings, lookUpCompany }: Props = $props();

	const uid = $props.id();
	const hintId = `${uid}-hint`;
	const docsMessages = {
		none: undefined,
		letter: m.again_letter,
		cv: m.again_cv,
		both: m.again_both
	} as const;

	let controller = $state<AbortController>();
	let researching = $state(false);
	let problem = $state<ErrorCode>();
	let cancelled = $state(false);
	let restoring = $state(false);
	let dismissedInterrupted = $state(false);
	let startedFromButton = false;
	let destroyed = false;

	let button = $state<HTMLButtonElement>();
	let cancelButton = $state<HTMLButtonElement>();

	const running = $derived(!!controller);
	const outdated = $derived(isOutdated(record, profile));
	const docsMessage = $derived(docsMessages[documentsReady(record)]);
	const interrupted = $derived(!!record.analysing && !running && !dismissedInterrupted);
	const previousDate = $derived(
		record.previousAnalysis
			? analysedOn({
					createdAt: record.createdAt,
					analysedAt: record.previousAnalysis.analysedAt
				})
			: undefined
	);
	const phase = $derived(researching ? m.analyse_researching() : m.analyse_running());

	async function finish(
		run: AbortController,
		outcome: { code?: ErrorCode; wasCancelled?: boolean; refresh?: boolean; announce?: string } = {}
	) {
		if (controller !== run) return;
		const returnFocus =
			document.activeElement === cancelButton ||
			(startedFromButton && document.activeElement === document.body);
		startedFromButton = false;
		controller = undefined;
		researching = false;
		if (outcome.wasCancelled) {
			cancelled = true;
			notify(m.again_cancelled());
		}
		if (outcome.code) {
			problem = outcome.code;
			notify(errorMessages[outcome.code]());
		}
		if (outcome.refresh) {
			await invalidate('app-ply:records');
			if (destroyed) return;
		}
		if (outcome.announce) notify(outcome.announce);
		if (returnFocus) {
			await tick();
			button?.focus();
		}
	}

	async function start() {
		if (!settings || running || restoring) return;
		const id = record.id;
		const posting = record.postingText;
		startedFromButton = document.activeElement === button;
		const run = (controller = new AbortController());
		problem = undefined;
		cancelled = false;
		dismissedInterrupted = true;

		let freshProfile: Profile | undefined;
		let lookUp: boolean;
		try {
			[freshProfile, lookUp] = await Promise.all([getProfile(), getLookUpCompany()]);
		} catch {
			await finish(run, { code: 'storage' });
			return;
		}
		if (controller !== run) return;
		if (!freshProfile) {
			await finish(run, { refresh: true });
			return;
		}

		try {
			const marked = await updateRecord(id, { analysing: true });
			if (controller !== run) return;
			if (!marked) {
				await finish(run, { refresh: true });
				return;
			}
		} catch {
			await finish(run, { code: 'storage' });
			return;
		}

		researching = lookUp;
		notify(lookUp ? m.analyse_researching() : m.analyse_running());

		const reply = await runAnalysis(
			{ settings, profile: freshProfile.markdown, posting, lookUp },
			run.signal,
			() => {
				if (controller !== run) return;
				researching = false;
				notify(m.analyse_running());
			}
		);
		if (controller !== run) return;

		if (!reply.ok) {
			const wasCancelled = reply.code === 'cancelled';
			let clearFailed = false;
			try {
				const cleared = await updateRecord(id, { analysing: undefined });
				if (controller !== run) return;
				if (!cleared) {
					await finish(run, { refresh: true });
					return;
				}
			} catch {
				if (controller !== run) return;
				clearFailed = true;
			}
			await finish(run, {
				wasCancelled,
				code: wasCancelled ? (clearFailed ? 'storage' : undefined) : reply.code,
				refresh: true
			});
			return;
		}

		let saved: ApplicationRecord | undefined;
		try {
			saved = await updateRecord(id, (stored) => ({
				...replaceAnalysis(stored, reply.data),
				analysing: undefined
			}));
		} catch {
			await finish(run, { code: 'storage' });
			return;
		}
		if (controller !== run) return;
		if (!saved) {
			await finish(run, { refresh: true });
			return;
		}
		await finish(run, { refresh: true, announce: m.again_done() });
	}

	async function undo() {
		if (running || restoring || !record.previousAnalysis) return;
		const id = record.id;
		restoring = true;
		problem = undefined;
		cancelled = false;
		dismissedInterrupted = true;
		let restored: ApplicationRecord | undefined;
		try {
			restored = await updateRecord(id, (stored) => {
				const patch = restoreAnalysis(stored);
				return patch ? { ...patch, analysing: undefined } : undefined;
			});
		} catch {
			if (destroyed) return;
			restoring = false;
			problem = 'storage';
			notify(errorMessages.storage());
			return;
		}
		if (destroyed) return;
		restoring = false;
		await invalidate('app-ply:records');
		if (destroyed || !restored) return;
		notify(m.doc_undone());
		await tick();
		button?.focus();
	}

	onDestroy(() => {
		destroyed = true;
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

<div class={['again', 'group', { 'notice careful': outdated }]} aria-busy={running}>
	{#if outdated}
		<p>{[m.again_outdated(), docsMessage?.()].filter(Boolean).join(' ')}</p>
	{/if}
	<div class="row">
		<button
			type="button"
			bind:this={button}
			disabled={!profile || !settings || running || restoring}
			aria-describedby={hintId}
			onclick={start}
		>
			{m.again_button()}
		</button>
		{#if running}
			<button type="button" bind:this={cancelButton} onclick={() => controller?.abort()}>
				{m.cancel()}
			</button>
		{/if}
		{#if previousDate && !running}
			<button type="button" class="restore" disabled={restoring} onclick={undo}>
				{m.again_restore({ date: formatDate(previousDate) })}
			</button>
		{/if}
		{#if !profile}
			<p class="hint" id={hintId}>{m.analyse_no_profile()}</p>
			<a class="hint" href={resolve('/profile/[[section=profileSection]]', { section: 'text' })}>
				{m.analyse_no_profile_link()}
			</a>
		{/if}
	</div>
	{#if running}
		<div class="group">
			<div class="progress"></div>
			<p class="phase">{phase}</p>
			<p class="hint" id={hintId}>{m.again_running_hint()}</p>
		</div>
	{:else if profile}
		<p class="hint" id={hintId}>{lookUpCompany ? m.again_hint_two() : m.again_hint_one()}</p>
	{/if}
	{#if interrupted}
		<p class={{ 'notice careful': !outdated }}>{m.again_interrupted()}</p>
	{/if}
	{#if cancelled}
		<p class="hint">{m.again_cancelled()}</p>
	{/if}
	{#if problem}
		<Problem code={problem} quiet />
	{/if}
</div>

<style>
	/* structure: inline-action-strip · palette: bordeaux/register · type: Source Serif 4/IBM Plex Sans · signature: single-button state strip aligned with the analysis sheet */
	.again {
		max-width: 72ch;
		overflow-wrap: anywhere;
	}
	.phase {
		color: var(--text);
	}
	.restore {
		max-width: 100%;
		white-space: normal;
		text-align: left;
	}
</style>
