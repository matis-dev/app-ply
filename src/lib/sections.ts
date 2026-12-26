import type { CvFacts } from './schemas';

/** The parts of the profile, in the order the page lists them. All but text, template, and certificates are CV details. */
export const sections = [
	'text',
	'template',
	'person',
	'contact',
	'jobs',
	'education',
	'skills',
	'certificates'
] as const;
export type Section = (typeof sections)[number];

const fields: Record<Section, readonly (keyof CvFacts)[]> = {
	text: [],
	template: [],
	person: ['name', 'title', 'summary'],
	contact: ['contact'],
	jobs: ['jobs'],
	education: ['education'],
	skills: ['skills', 'languages'],
	certificates: []
};

/** The sections whose CV details are not saved yet. */
export const changedSections = (facts?: CvFacts, saved?: CvFacts): Section[] =>
	sections.filter((section) =>
		fields[section].some(
			(field) => JSON.stringify(facts?.[field]) !== JSON.stringify(saved?.[field])
		)
	);
