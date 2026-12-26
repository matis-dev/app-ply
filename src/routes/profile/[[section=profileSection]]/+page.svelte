<script lang="ts">
	import { onDestroy, tick } from 'svelte';
	import { beforeNavigate } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import type { PageProps } from './$types';
	import { post } from '#lib/api.ts';
	import { withoutBlanks } from '#lib/documents/edit.ts';
	import type { ErrorCode } from '#lib/errors.ts';
	import { m } from '#lib/paraglide/messages.js';
	import { cvFactsReply, type CvFacts } from '#lib/schemas.ts';
	import { changedSections, sections } from '#lib/sections.ts';
	import { saveCvDetails } from '#lib/storage/db.ts';
	import CertificatesSection from '#lib/ui/CertificatesSection.svelte';
	import CvFields from '#lib/ui/CvFields.svelte';
	import CvMap from '#lib/ui/CvMap.svelte';
	import { lengthNames } from '#lib/ui/length-names.ts';
	import { notify } from '#lib/ui/notifications.svelte.ts';
	import PhotoField from '#lib/ui/PhotoField.svelte';
	import Problem from '#lib/ui/Problem.svelte';
	import ProfileText from '#lib/ui/ProfileText.svelte';
	import TemplateGallery from '#lib/ui/TemplateGallery.svelte';
	import { templateNames } from '#lib/ui/template-names.ts';

	const ROUTE = '/profile/[[section=profileSection]]';
	const texts = {
		text: { title: m.section_text, hint: m.section_text_hint },
		template: { title: m.section_template, hint: m.section_template_hint },
		person: { title: m.section_person, hint: m.section_person_hint },
		contact: { title: m.section_contact, hint: m.section_contact_hint },
		jobs: { title: m.section_jobs, hint: m.section_jobs_hint },
		education: { title: m.section_education, hint: m.section_education_hint },
		skills: { title: m.section_skills, hint: m.section_skills_hint },
		certificates: { title: m.section_certificates, hint: m.section_certificates_hint }
	};

	let { data }: PageProps = $props();
	// svelte-ignore state_referenced_locally
	const start = data.profile ? 'person' : 'text';
	const section = $derived(page.params.section ?? start);
	const editing = $derived(!['text', 'template', 'certificates'].includes(section));

	// Both texts live here, so a change in one section is known in all of them.
	// svelte-ignore state_referenced_locally
	let profile = $state.raw(data.profile);
	// svelte-ignore state_referenced_locally
	let markdown = $state(data.profile?.markdown ?? '');
	// svelte-ignore state_referenced_locally
	let photo = $state(data.photo);
	// svelte-ignore state_referenced_locally
	let template = $state(data.template);
	// svelte-ignore state_referenced_locally
	let length = $state(data.length);
	// svelte-ignore state_referenced_locally
	let certificates = $state.raw(data.certificates);
	// svelte-ignore state_referenced_locally
	let facts = $state<CvFacts | undefined>(data.details?.facts);
	// svelte-ignore state_referenced_locally
	let saved = $state.raw(data.details);
	let controller = $state<AbortController>();
	let problem = $state<ErrorCode>();

	const changed = $derived([
		...(markdown === (profile?.markdown ?? '') ? [] : ['text']),
		...changedSections(facts, saved?.facts)
	]);
	const cvUnsaved = $derived(changed.some((name) => name !== 'text'));
	const outdated = $derived(!!saved && !!profile && profile.updatedAt > saved.updatedAt);

	async function fill() {
		const run = (controller = new AbortController());
		const first = !facts;
		problem = undefined;
		notify(m.cv_filling());
		const reply = await post(
			'cvDetails',
			{ settings: data.settings, profile: profile?.markdown },
			cvFactsReply,
			run.signal
		);
		if (controller !== run) return;
		controller = undefined;
		if (!reply.ok) {
			problem = reply.code;
			return;
		}
		// Nothing is saved yet, so details that were edited by hand can still be kept.
		const jobs = reply.data.jobs.map((job) => ({ ...job, id: crypto.randomUUID().slice(0, 8) }));
		facts = { ...reply.data, jobs };
		notify(m.cv_filled());
		if (!first) return;
		// The button that was pressed has moved to the other pane.
		await tick();
		document.querySelector<HTMLElement>('h1')?.focus();
	}

	async function save(event: SubmitEvent) {
		event.preventDefault();
		if (!facts) return;
		problem = undefined;
		try {
			const details = {
				facts: withoutBlanks($state.snapshot(facts)),
				updatedAt: new Date().toISOString()
			};
			await saveCvDetails(details);
			saved = details;
			facts = structuredClone(details.facts);
			notify(m.cv_saved());
		} catch {
			problem = 'storage';
		}
	}

	beforeNavigate(({ cancel, to, willUnload }) => {
		if (!willUnload && to?.route.id === ROUTE) return;
		if (changed.length && (willUnload || !confirm(m.profile_leave()))) cancel();
	});
	onDestroy(() => {
		const run = controller;
		controller = undefined;
		run?.abort();
	});
</script>

<svelte:head><title>{texts[section].title()} · {m.app_name()}</title></svelte:head>

{#snippet filling()}
	{#if !profile}
		<p class="notice careful">
			{m.cv_no_profile()}
			<a href={resolve(ROUTE, { section: 'text' })}>{m.analyse_no_profile_link()}</a>
		</p>
	{:else}
		<div class="row">
			<button type="button" class={{ primary: !facts }} disabled={!!controller} onclick={fill}>
				{controller ? m.cv_filling() : facts ? m.cv_fill_again() : m.cv_fill()}
			</button>
			{#if controller}
				<button type="button" onclick={() => controller?.abort()}>{m.cancel()}</button>
			{/if}
		</div>
	{/if}
	{#if problem}<Problem code={problem} />{/if}
{/snippet}

<div class="panes three">
	<nav class="pane list tinted stack" aria-label={m.profile_sections()}>
		<div class="group">
			<h2>{m.profile_title()}</h2>
			<p class="hint">{m.profile_intro()}</p>
		</div>
		<ul>
			{#each sections as name (name)}
				<li>
					<a
						href={resolve(ROUTE, { section: name })}
						aria-current={section === name ? 'page' : undefined}
					>
						<strong>{texts[name].title()}</strong>
						{#if name === 'template'}
							<span class="hint">
								{m.template_summary({
									template: templateNames[template].name(),
									length: lengthNames[length]()
								})}
							</span>
						{:else if changed.includes(name)}
							<span class="hint">{m.profile_unsaved()}</span>
						{/if}
					</a>
				</li>
			{/each}
		</ul>
	</nav>

	<ProfileText
		open={section === 'text'}
		title={m.section_text()}
		hint={m.section_text_hint()}
		settings={data.settings}
		bind:profile
		bind:markdown
	/>

	<TemplateGallery
		open={section === 'template'}
		title={m.section_template()}
		hint={m.section_template_hint()}
		{facts}
		{photo}
		bind:template
		bind:length
	/>

	<CertificatesSection
		open={section === 'certificates'}
		title={m.section_certificates()}
		hint={m.section_certificates_hint()}
		bind:certificates
	/>

	<section class="pane" hidden={!editing} aria-labelledby="map-title">
		<div class="stack map">
			<div class="map-head">
				<h2 id="map-title">{facts ? m.map_title() : m.cv_empty()}</h2>
				{#if facts}
					<p class="hint map-default">
						{m.template_summary({
							template: templateNames[template].name(),
							length: lengthNames[length]()
						})}
						<a
							href={resolve(ROUTE, { section: 'template' })}
							aria-label={m.map_change_template_label()}
						>
							{m.map_change_template()}
						</a>
					</p>
				{/if}
			</div>
			{#if facts}
				<CvMap {facts} {photo} {section} {template} {length} />
			{:else}
				<p>{m.cv_empty_text()}</p>
				{@render filling()}
				<p class="hint">{m.map_empty()}</p>
			{/if}
		</div>
	</section>

	<div class="pane details stack" hidden={!editing}>
		<div class="group">
			{#if editing}<h1 tabindex="-1">{texts[section].title()}</h1>{/if}
			<p class="hint">{texts[section].hint()}</p>
		</div>
		{#if outdated}<p class="notice careful">{m.cv_outdated()}</p>{/if}
		<div class="stack" hidden={section !== 'person'}><PhotoField bind:photo /></div>
		{#if facts}
			<form class="stack" onsubmit={save}>
				<CvFields bind:cv={facts} {section} />
				<div class="row save">
					<button class="primary" disabled={!cvUnsaved}>{m.cv_save()}</button>
					{#if cvUnsaved}<span class="hint">{m.profile_unsaved()}</span>{/if}
				</div>
			</form>
			{@render filling()}
		{/if}
	</div>
</div>

<style>
	/* Eight sections fit on every screen, so this list never scrolls. */
	nav ul {
		max-height: none;
	}
	strong {
		font-weight: 600;
	}
	.map {
		gap: var(--space-3);
		max-width: 46rem;
		margin-inline: auto;
	}
	.map-head {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2) var(--space-4);
		justify-content: space-between;
		align-items: baseline;
	}
	.map-default {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		align-items: baseline;
	}
	.map-default a {
		display: inline-block;
		padding: var(--space-1) var(--space-2);
		margin: calc(-1 * var(--space-1)) calc(-1 * var(--space-2));
		font-weight: 600;
	}
	/* The CV stays in view while its parts are edited beside it. */
	@media (min-width: 69rem) {
		.map {
			position: sticky;
			top: 0;
			/* Small enough to show the whole A4 page at once, down to a readable size. */
			max-width: clamp(30rem, (100vh - 7.5rem) * 210 / 297, 46rem);
			max-height: 100vh;
			overflow-y: auto;
			padding: var(--space-2) var(--space-2) var(--space-4);
			margin-top: calc(-1 * var(--space-2));
		}
	}
	.save {
		position: sticky;
		bottom: 0;
		padding: var(--space-3) 0;
		background: var(--canvas);
		border-top: 1px solid var(--border);
	}
</style>
