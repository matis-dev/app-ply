<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { post } from '../api';
	import type { ErrorCode } from '../errors';
	import { companyFrom } from '../jobs';
	import { m } from '#lib/paraglide/messages.js';
	import {
		COMPANIES_MAX,
		companyPreviewSchema,
		followKey,
		type Company,
		type CompanyRequest
	} from '../schemas';
	import { followCompany, getCompanies, unfollowCompany } from '../storage/db';
	import { openCount } from './job-names';
	import { notify } from './notifications.svelte.ts';
	import Problem from './Problem.svelte';

	type Props = {
		companies: Company[];
		suggesting?: boolean;
		onsuggest?: (field: string) => void;
		oncancelSuggest?: () => void;
	};
	let { companies = $bindable(), suggesting = false, onsuggest, oncancelSuggest }: Props = $props();

	let url = $state('');
	let field = $state('');
	let loading = $state(false);
	let problem = $state<ErrorCode>();
	let problemKey = $state(0);
	let already = $state('');
	let preview = $state<{ request: CompanyRequest; open: number; titles: string[] }>();
	let companyName = $state('');
	let details = $state<HTMLDetailsElement>();
	let urlInput = $state<HTMLInputElement>();
	let suggestInput = $state<HTMLInputElement>();
	let previewHeading = $state<HTMLElement>();
	let controller: AbortController | undefined;
	let active = true;

	export function focusSuggest(): boolean {
		if (!details?.open || !suggestInput) return false;
		suggestInput.focus();
		return true;
	}

	function suggest(event: SubmitEvent) {
		event.preventDefault();
		onsuggest?.(field);
	}

	const atLimit = $derived(companies.length >= COMPANIES_MAX);
	const same = (a: CompanyRequest, b: CompanyRequest) => followKey(a) === followKey(b);

	function failWith(code: ErrorCode) {
		problem = code;
		problemKey++;
	}

	async function showJobs(event: SubmitEvent) {
		event.preventDefault();
		if (atLimit) return;
		problem = undefined;
		already = '';
		preview = undefined;
		const parsed = companyFrom(url);
		if (!parsed) {
			controller?.abort();
			controller = undefined;
			loading = false;
			failWith('company-link');
			return;
		}
		const known = companies.find((company) => same(company, parsed));
		if (known) {
			controller?.abort();
			controller = undefined;
			loading = false;
			already = m.companies_already({ name: known.name });
			notify(already);
			return;
		}
		controller?.abort();
		const run = (controller = new AbortController());
		loading = true;
		notify(m.companies_loading());
		const reply = await post('company', parsed, companyPreviewSchema, run.signal);
		if (!active || controller !== run) return;
		controller = undefined;
		loading = false;
		if (!reply.ok) {
			if (reply.code !== 'cancelled') failWith(reply.code);
			return;
		}
		preview = { request: parsed, open: reply.data.open, titles: reply.data.titles };
		companyName = parsed.slug;
		await tick();
		previewHeading?.focus();
	}

	async function confirmFollow(event: SubmitEvent) {
		event.preventDefault();
		const name = companyName.trim();
		if (!preview || !name || atLimit) return;
		problem = undefined;
		already = '';
		const target: Company = { ...preview.request, name };
		try {
			const before = companies;
			const latest = await followCompany(target);
			if (!active) return;
			companies = latest;
			const saved = latest.find((company) => same(company, target));
			preview = undefined;
			url = '';
			companyName = '';
			if (saved && !before.some((company) => same(company, saved)))
				notify(m.companies_followed({ name: saved.name }));
			else if (saved) {
				already = m.companies_already({ name: saved.name });
				notify(already);
			}
			await tick();
			urlInput?.focus();
		} catch {
			if (!active) return;
			const stored = await getCompanies().catch(() => undefined);
			if (stored) companies = stored;
			failWith('storage');
		}
	}

	async function cancelPreview() {
		preview = undefined;
		companyName = '';
		problem = undefined;
		already = '';
		await tick();
		urlInput?.focus();
	}

	async function stopFollowing(company: Company) {
		problem = undefined;
		already = '';
		try {
			const latest = await unfollowCompany({ system: company.system, slug: company.slug });
			if (!active) return;
			companies = latest;
			notify(m.companies_unfollowed({ name: company.name }));
			await tick();
			urlInput?.focus();
		} catch {
			if (!active) return;
			const stored = await getCompanies().catch(() => undefined);
			if (stored) companies = stored;
			failWith('storage');
		}
	}

	onDestroy(() => {
		active = false;
		controller?.abort();
		controller = undefined;
	});
</script>

<details class="companies" aria-busy={loading} bind:this={details}>
	<summary>{m.companies_summary({ count: companies.length })}</summary>
	<div class="stack body">
		{#if !companies.length && !preview}
			<p class="hint">{m.companies_empty()}</p>
		{/if}
		<form class="group" onsubmit={showJobs}>
			<div class="field">
				<label for="company-url">{m.companies_url()}</label>
				<input
					id="company-url"
					type="text"
					inputmode="url"
					maxlength="4000"
					aria-describedby="company-url-hint"
					bind:this={urlInput}
					bind:value={url}
				/>
				<p class="hint" id="company-url-hint">{m.companies_url_hint()}</p>
			</div>
			<div class="row">
				<button
					type="submit"
					disabled={atLimit}
					aria-describedby={atLimit ? 'companies-limit' : undefined}
				>
					{m.companies_show()}
				</button>
				{#if atLimit}
					<p class="hint" id="companies-limit">{m.companies_limit({ count: COMPANIES_MAX })}</p>
				{/if}
			</div>
		</form>

		{#if loading}
			<div class="group">
				<div class="progress"></div>
				<p class="hint">{m.companies_loading()}</p>
			</div>
		{/if}

		{#if problem}
			{#key problemKey}<Problem code={problem} />{/key}
		{/if}

		{#if already}
			<p class="notice careful">{already}</p>
		{/if}

		{#if preview}
			<form class="group preview" onsubmit={confirmFollow}>
				<h2 tabindex="-1" bind:this={previewHeading}>{openCount(preview.open)}</h2>
				{#if preview.titles.length}
					<ul class="titles">
						{#each preview.titles as title, index (index)}
							<li>{title}</li>
						{/each}
					</ul>
				{/if}
				<div class="field">
					<label for="company-name">{m.companies_name()}</label>
					<input id="company-name" type="text" maxlength="100" bind:value={companyName} />
				</div>
				<div class="row">
					<button type="submit" disabled={!companyName.trim() || atLimit}>
						{m.companies_follow()}
					</button>
					<button type="button" onclick={cancelPreview}>{m.cancel()}</button>
				</div>
			</form>
		{/if}

		{#if companies.length}
			<ul class="followed">
				{#each companies as company (followKey(company))}
					<li>
						<span>{company.name}</span>
						<button type="button" onclick={() => stopFollowing(company)}>
							{m.companies_unfollow()}
							<span class="visually-hidden">{company.name}</span>
						</button>
					</li>
				{/each}
			</ul>
		{/if}

		{#if onsuggest}
			<form class="group suggest" onsubmit={suggest}>
				<div class="field">
					<label for="suggest-field">{m.suggestions_field()}</label>
					<input
						id="suggest-field"
						type="text"
						maxlength="200"
						aria-describedby="suggest-field-hint"
						bind:this={suggestInput}
						bind:value={field}
					/>
					<p class="hint" id="suggest-field-hint">{m.suggestions_hint()}</p>
				</div>
				<div class="row">
					<button type="submit">{m.suggestions_button()}</button>
					{#if suggesting}
						<button type="button" onclick={oncancelSuggest}>{m.cancel()}</button>
					{/if}
				</div>
			</form>
		{/if}
	</div>
</details>

<style>
	.companies {
		padding-top: var(--space-4);
		border-top: 1px solid var(--border);
	}
	.body {
		margin-top: var(--space-4);
	}
	.preview {
		padding-top: var(--space-3);
		border-top: 1px solid var(--border);
	}
	h2 {
		font-size: var(--step-2);
	}
	.titles {
		display: grid;
		gap: var(--space-1);
		padding-left: var(--space-4);
		font-size: var(--step-0);
		overflow-wrap: anywhere;
	}
	.followed {
		list-style: none;
		border-bottom: 1px solid var(--border);
	}
	.followed li {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		justify-content: space-between;
		align-items: center;
		padding: var(--space-2) 0;
		border-top: 1px solid var(--border);
	}
	.followed span:first-child {
		min-width: 0;
		overflow-wrap: anywhere;
		font-weight: 600;
	}
	.followed button {
		position: relative;
	}
	.suggest {
		padding-top: var(--space-3);
		border-top: 1px solid var(--border);
	}
</style>
