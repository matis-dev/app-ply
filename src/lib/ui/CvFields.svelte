<script lang="ts">
	import { tick } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { CvFacts } from '../schemas';
	import type { Section } from '../sections';
	import LinesField from './LinesField.svelte';
	import TextField from './TextField.svelte';

	/** Every section stays in the page, so nothing typed is lost; only the open one is shown. */
	let { cv = $bindable(), section }: { cv: CvFacts; section: Section } = $props();
	let form = $state<HTMLElement>();
	let added = $state('');

	/** The first field of a new entry gets the focus. */
	async function focusNew(entry: string) {
		await tick();
		const entries = form?.querySelectorAll(entry) ?? [];
		[...entries].at(-1)?.querySelector('input')?.focus();
	}
	/** After an entry is removed, focus moves to the button that adds one. */
	async function focusAdd(button: string) {
		await tick();
		form?.querySelector<HTMLElement>(button)?.focus();
	}
	function addJob() {
		const id = crypto.randomUUID().slice(0, 8);
		cv.jobs.push({ id, start: '', title: '', employer: '', place: '', bullets: [] });
		added = id;
		void focusNew('.job');
	}
	function removeJob(index: number) {
		cv.jobs.splice(index, 1);
		void focusAdd('.add-job');
	}
	function addCourse() {
		cv.education.push({ start: '', title: '', place: '' });
		void focusNew('.course');
	}
	function removeCourse(index: number) {
		cv.education.splice(index, 1);
		void focusAdd('.add-course');
	}
	function addGroup() {
		cv.skills.push({ name: '', items: [] });
		void focusNew('.skills');
	}
	function removeGroup(index: number) {
		cv.skills.splice(index, 1);
		void focusAdd('.add-group');
	}
</script>

<div bind:this={form}>
	<div class="stack" hidden={section !== 'person'}>
		<TextField label={m.cv_name()} bind:value={cv.name} />
		<TextField label={m.cv_job_title()} bind:value={cv.title} />
		<TextField label={m.cv_summary()} rows={6} maxlength={3000} bind:value={cv.summary} />
	</div>

	<div class="stack" hidden={section !== 'contact'}>
		<TextField label={m.cv_email()} bind:value={cv.contact.email} />
		<TextField label={m.cv_phone()} bind:value={cv.contact.phone} />
		<TextField label={m.cv_street()} bind:value={cv.contact.street} />
		<TextField label={m.cv_city()} bind:value={cv.contact.city} />
		<TextField label={m.cv_linkedin()} bind:value={cv.contact.linkedin} />
		<TextField label={m.cv_website()} bind:value={cv.contact.website} />
	</div>

	<div class="stack" hidden={section !== 'jobs'}>
		{#each cv.jobs as job, index (job.id)}
			<details class="job" open={index === 0 || job.id === added}>
				<summary>
					{job.title || m.cv_job({ number: index + 1 })}
					{#if job.employer}<span class="hint">{job.employer}</span>{/if}
				</summary>
				<fieldset class="stack">
					<legend class="visually-hidden">{m.cv_job({ number: index + 1 })}</legend>
					<TextField label={m.cv_job_role()} bind:value={job.title} />
					<TextField label={m.cv_employer()} bind:value={job.employer} />
					<TextField label={m.cv_place()} bind:value={job.place} />
					<div class="pair">
						<TextField label={m.cv_start()} bind:value={job.start} />
						<TextField
							label={m.cv_end()}
							bind:value={() => job.end, (end) => (job.end = end || undefined)}
						/>
					</div>
					<LinesField label={m.cv_bullets()} rows={8} bind:lines={job.bullets} />
					<div class="row">
						<button type="button" onclick={() => removeJob(index)}>
							{m.cv_remove_job({ number: index + 1 })}
						</button>
					</div>
				</fieldset>
			</details>
		{/each}
		<div class="row">
			<button type="button" class="add-job" onclick={addJob}>{m.cv_add_job()}</button>
		</div>
	</div>

	<div class="stack" hidden={section !== 'education'}>
		{#each cv.education as course, index (course)}
			<fieldset class="stack entry course">
				<legend>{m.cv_course({ number: index + 1 })}</legend>
				<TextField label={m.cv_course_title()} bind:value={course.title} />
				<TextField label={m.cv_course_place()} bind:value={course.place} />
				<div class="pair">
					<TextField label={m.cv_start()} bind:value={course.start} />
					<TextField
						label={m.cv_end()}
						bind:value={() => course.end, (end) => (course.end = end || undefined)}
					/>
				</div>
				<div class="row">
					<button type="button" onclick={() => removeCourse(index)}>
						{m.cv_remove_course({ number: index + 1 })}
					</button>
				</div>
			</fieldset>
		{/each}
		<div class="row">
			<button type="button" class="add-course" onclick={addCourse}>{m.cv_add_course()}</button>
		</div>
	</div>

	<div class="stack" hidden={section !== 'skills'}>
		{#each cv.skills as group, index (group)}
			<fieldset class="stack entry skills">
				<legend>{m.cv_group({ number: index + 1 })}</legend>
				<TextField label={m.cv_group_name()} bind:value={group.name} />
				<LinesField label={m.cv_group_items()} bind:lines={group.items} />
				<div class="row">
					<button type="button" onclick={() => removeGroup(index)}>
						{m.cv_remove_group({ number: index + 1 })}
					</button>
				</div>
			</fieldset>
		{/each}
		<div class="row">
			<button type="button" class="add-group" onclick={addGroup}>{m.cv_add_group()}</button>
		</div>
		<fieldset class="stack">
			<legend>{m.cv_languages()}</legend>
			<TextField label={m.cv_languages_de()} bind:value={cv.languages.de} />
			<TextField label={m.cv_languages_en()} bind:value={cv.languages.en} />
		</fieldset>
	</div>
</div>

<style>
	legend {
		margin-bottom: var(--space-3);
		font: 600 var(--step-2) / 1.3 var(--font-display);
	}
	.entry,
	.job {
		padding-bottom: var(--space-5);
		border-bottom: 1px solid var(--border);
	}
	.job:not([open]) {
		padding-bottom: var(--space-4);
	}
	summary span {
		display: block;
		padding-left: 1.05rem;
		font-weight: 400;
	}
	.job fieldset {
		margin-top: var(--space-4);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 9rem), 1fr));
		gap: var(--space-4);
		align-items: end;
	}
</style>
