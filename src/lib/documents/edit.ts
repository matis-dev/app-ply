import type {
	Analysis,
	ApplicationRecord,
	CvContent,
	CvFacts,
	CvLength,
	CvReply,
	DocumentPageData,
	Documents
} from '../schemas';
import { templates, type TemplateId } from '../templates';
import { suggestLanguage } from './labels';

export const newDocuments = (
	analysis: Analysis,
	template: TemplateId = 'styled',
	length: CvLength = 'one'
): Documents => ({
	type: 'letter',
	language: suggestLanguage(analysis.language.recommended),
	template,
	// As in the owner's own files: the letter has the photo, the CV does not.
	photo: { letter: true, cv: false },
	letter: {},
	cv: {},
	length,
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
	const { type, language, template, length } = documents;
	const base = { language, template, ...(photo && documents.photo[type] && { photo }) };
	if (type === 'letter') {
		const content = documents.letter[language]?.current;
		return content && { type, content, ...base };
	}
	const content = documents.cv[language]?.current;
	return content && { type, content: withoutBlanks(content), length, ...base };
}

/** Letter, then CV, each only if written in the current language. Empty when there is nothing to keep. */
export function pagesToSend(
	{ documents }: Pick<ApplicationRecord, 'documents'>,
	photo?: string
): DocumentPageData[] {
	if (!documents) return [];
	return (['letter', 'cv'] as const)
		.map((type) => toPage({ ...documents, type }, photo))
		.filter((page) => page !== undefined);
}

/** Most lines of a CV are bullets that end before the edge, so there the template hardly matters. */
const CV_LINE = 55;

export const shortenRequest = (
	lines: number,
	{ type, template }: Pick<Documents, 'type' | 'template'>
) =>
	`The text is about ${lines + 1} printed lines too long for the page. A line holds about ${type === 'letter' ? templates[template].letterLine : CV_LINE} characters. Shorten it by at least that much and keep the strongest points.`;
