import type {
	Analysis,
	CvContent,
	CvFacts,
	CvReply,
	DocumentPageData,
	Documents
} from '../schemas';
import { suggestLanguage } from './labels';

export const newDocuments = (analysis: Analysis): Documents => ({
	type: 'letter',
	language: suggestLanguage(analysis.language.recommended),
	template: 'styled',
	// As in the owner's own files: the letter has the photo, the CV does not.
	photo: { letter: true, cv: false },
	letter: {},
	cv: {},
	running: false
});

/** Text fields hold one entry per line, so empty lines are dropped before saving or printing. */
export const withoutBlanks = <T extends CvFacts | CvContent>(cv: T): T => ({
	...cv,
	jobs: cv.jobs.map((job) => ({ ...job, bullets: job.bullets.filter((line) => line.trim()) })),
	skills: cv.skills.map((group) => ({ ...group, items: group.items.filter((line) => line.trim()) }))
});

/** The part of a CV the AI may change, in the shape it answers with. */
export const cvWording = ({ summary, jobs, skills }: CvContent): CvReply => ({
	summary,
	jobs: jobs.map(({ id, bullets }) => ({ id, bullets })),
	skills: skills.flatMap(({ items }) => items)
});

/** The page to preview and print, or nothing while that text is not written yet. */
export function toPage(documents: Documents, photo?: string): DocumentPageData | undefined {
	const { type, language, template } = documents;
	const base = { language, template, ...(photo && documents.photo[type] && { photo }) };
	if (type === 'letter') {
		const content = documents.letter[language]?.current;
		return content && { type, content, ...base };
	}
	const content = documents.cv[language]?.current;
	return content && { type, content: withoutBlanks(content), ...base };
}

export const shortenRequest = (lines: number) =>
	`The text is about ${lines + 1} printed lines too long for the page. A line holds about 55 characters. Shorten it by at least that much and keep the strongest points.`;
