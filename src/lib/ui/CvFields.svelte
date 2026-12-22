<script lang="ts">
	import { tick } from 'svelte';
	import { m } from '#lib/paraglide/messages.js';
	import type { CvFacts } from '../schemas';
	import LinesField from './LinesField.svelte';
	import TextField from './TextField.svelte';

	let { cv = $bindable() }: { cv: CvFacts } = $props();
	let form = $state<HTMLElement>();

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
		void focusNew('.group');
	}
	function removeGroup(index: number) {
		cv.skills.splice(index, 1);
		void focusAdd('.add-group');
	}
</script>

<div class="stack" bind:this={form}>
	<fieldset class="stack">
		<legend>{m.cv_person()}</legend>
		<div class="pair">
			<TextField label={m.cv_name()} bind:value={cv.name} />
			<TextField label={m.cv_job_title()} bind:value={cv.title} />
		</div>
		<TextField label={m.cv_summary()} rows={4} maxlength={3000} bind:value={cv.summary} />
	</fieldset>

	<fieldset class="stack">
		<legend>{m.cv_contact()}</legend>
		<div class="pair">
			<TextField label={m.cv_email()} bind:value={cv.contact.email} />
			<TextField label={m.cv_phone()} bind:value={cv.contact.phone} />
			<TextField label={m.cv_street()} bind:value={cv.contact.street} />
			<TextField label={m.cv_city()} bind:value={cv.contact.city} />
			<TextField label={m.cv_linkedin()} bind:value={cv.contact.linkedin} />
			<TextField label={m.cv_website()} bind:value={cv.contact.website} />
		</div>
	</fieldset>

	<h2>{m.cv_jobs()}</h2>
	{#each cv.jobs as job, index (job.id)}
		<fieldset class="stack job">
			<legend>{m.cv_job({ number: index + 1 })}</legend>
			<div class="pair">
				<TextField label={m.cv_job_role()} bind:value={job.title} />
				<TextField label={m.cv_employer()} bind:value={job.employer} />
				<TextField label={m.cv_place()} bind:value={job.place} />
				<TextField label={m.cv_start()} bind:value={job.start} />
				<TextField
					label={m.cv_end()}
					bind:value={() => job.end, (end) => (job.end = end || undefined)}
				/>
			</div>
			<LinesField label={m.cv_bullets()} bind:lines={job.bullets} />
			<div class="row">
				<button type="button" onclick={() => removeJob(index)}>
					{m.cv_remove_job({ number: index + 1 })}
				</button>
			</div>
		</fieldset>
	{/each}
	<div class="row">
		<button type="button" class="add-job" onclick={addJob}>{m.cv_add_job()}</button>
	</div>

	<h2>{m.cv_education()}</h2>
	{#each cv.education as course, index (course)}
		<fieldset class="stack course">
			<legend>{m.cv_course({ number: index + 1 })}</legend>
			<div class="pair">
				<TextField label={m.cv_course_title()} bind:value={course.title} />
				<TextField label={m.cv_course_place()} bind:value={course.place} />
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

	<h2>{m.cv_skills()}</h2>
	{#each cv.skills as group, index (group)}
		<fieldset class="stack group">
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
		<div class="pair">
			<TextField label={m.cv_languages_de()} bind:value={cv.languages.de} />
			<TextField label={m.cv_languages_en()} bind:value={cv.languages.en} />
		</div>
	</fieldset>
</div>

<style>
	legend {
		margin-bottom: var(--space-3);
		font: 700 var(--step-1) / 1.3 var(--font-display);
		text-transform: uppercase;
	}
	fieldset {
		padding-bottom: var(--space-5);
		border-bottom: 1px solid var(--border);
	}
	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 14rem), 1fr));
		gap: var(--space-4);
	}
</style>
