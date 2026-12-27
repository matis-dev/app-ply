import { describe, expect, it } from 'vitest';
import { analysis, cvAnswer, facts, letterText, photo, record } from '../../../tests/samples.ts';
import { documentsSchema, type Documents } from '../schemas';
import { templateIds } from '../templates';
import { buildCv } from './build-cv';
import {
	cvWording,
	newDocuments,
	pagesToSend,
	shortenRequest,
	toPage,
	withoutBlanks
} from './edit';
import { formatPeriod, labels, suggestLanguage } from './labels';

describe('buildCv', () => {
	it('uses the new wording and the order of the skills', () => {
		const cv = buildCv(facts, cvAnswer, 'de');
		expect(cv.summary).toBe(cvAnswer.summary);
		expect(cv.jobs[0].bullets).toEqual(['Buchungsanwendung in React gebaut.']);
		expect(cv.skills).toEqual([
			{ name: 'Dev skills', items: ['React', 'TypeScript'] },
			{ name: 'UI/UX skills', items: ['WCAG'] }
		]);
		expect(cv.languages).toBe('Polnisch, Englisch, Deutsch');
	});
	it('keeps a job the answer leaves out, with its own bullets', () => {
		expect(buildCv(facts, cvAnswer, 'en').jobs[1]).toEqual(facts.jobs[1]);
	});
	it('takes no employer, title, or date from the answer, and adds no job', () => {
		const forged = {
			...cvAnswer,
			jobs: [
				{ id: 'job-a', bullets: [], title: 'CTO', employer: 'NASA', start: '1999' },
				{ id: 'job-x', bullets: ['Ran NASA.'] }
			]
		};
		const { jobs } = buildCv(facts, forged, 'en');
		expect(jobs.map(({ id }) => id)).toEqual(['job-a', 'job-b']);
		expect(jobs[0]).toEqual({ ...facts.jobs[0], bullets: [] });
	});
	it('drops invented skills, and a group with nothing left', () => {
		const { skills } = buildCv(facts, { ...cvAnswer, skills: ['Kubernetes', 'php'] }, 'en');
		expect(skills).toEqual([{ name: 'Dev skills', items: ['PHP'] }]);
	});
	it('keeps every skill when none of the answer matches', () => {
		expect(buildCv(facts, { ...cvAnswer, skills: ['Kubernetes'] }, 'en').skills).toEqual(
			facts.skills
		);
	});
});

describe('labels', () => {
	it('writes a period in the language of the document', () => {
		expect(formatPeriod({ start: '2018', end: '2022' }, 'de')).toBe('2018 - 2022');
		expect(formatPeriod({ start: '2022' }, 'de')).toBe('seit 2022');
		expect(formatPeriod({ start: '2022' }, 'en')).toBe('since 2022');
	});
	it('names the skills section in both languages', () => {
		expect(labels.de.skills).toBe('Kenntnisse');
		expect(labels.en.skills).toBe('Skills');
	});
	it.each([
		['German', 'de'],
		['Deutsch, formell', 'de'],
		['English (German is optional)', 'en'],
		['Not stated', 'en']
	])('suggests the language for "%s"', (text, language) => {
		expect(suggestLanguage(text)).toBe(language);
	});
});

describe('documents of a record', () => {
	const fresh = newDocuments(analysis);
	const { name, title, contact } = facts;
	const letter = { name, title, contact, ...letterText };
	const cv = buildCv(facts, cvAnswer, 'de');

	it('start in the recommended language, with nothing written', () => {
		expect(documentsSchema.parse(fresh)).toEqual(fresh);
		expect(fresh.language).toBe('de');
		expect(toPage(fresh)).toBeUndefined();
		expect(toPage({ ...fresh, type: 'cv' })).toBeUndefined();
	});
	it('start with the chosen template and length', () => {
		expect(fresh).toMatchObject({ template: 'styled', length: 'one' });
		expect(newDocuments(analysis, 'swiss', 'more')).toMatchObject({
			template: 'swiss',
			length: 'more'
		});
	});
	it('saved before there was a choice of length stay valid', () => {
		const { success } = documentsSchema.safeParse({ ...fresh, length: undefined });
		expect(success).toBe(true);
	});
	it('pass the length on for a CV only', () => {
		const written: Documents = {
			...fresh,
			length: 'more',
			letter: { de: { current: letter, request: '' } },
			cv: { de: { current: cv, request: '' } }
		};
		expect(toPage({ ...written, type: 'cv' })).toHaveProperty('length', 'more');
		expect(toPage(written)).not.toHaveProperty('length');
	});
	it('show the photo only where it is switched on', () => {
		const written = {
			...fresh,
			letter: { de: { current: letter, request: '' } },
			cv: { de: { current: cv, request: '' } }
		};
		expect(toPage(written, photo)).toMatchObject({ type: 'letter', content: letter, photo });
		expect(toPage(written)).not.toHaveProperty('photo');
		expect(toPage({ ...written, type: 'cv' }, photo)).not.toHaveProperty('photo');
	});
	it('passes every template id through to the printable page', () => {
		const written = { ...fresh, letter: { de: { current: letter, request: '' } } };
		for (const template of templateIds)
			expect(toPage({ ...written, template })?.template).toBe(template);
	});
	it('drop empty lines from the text fields', () => {
		const typed = {
			...cv,
			jobs: [{ ...cv.jobs[0], bullets: ['One', '', '  '] }],
			skills: [{ name: 'Dev', items: ['React', ''] }]
		};
		const tidy = withoutBlanks(typed);
		expect(tidy.jobs[0].bullets).toEqual(['One']);
		expect(tidy.skills[0].items).toEqual(['React']);
	});
	it('send the AI only the wording of a CV, not its facts', () => {
		const wording = cvWording(cv);
		expect(Object.keys(wording)).toEqual(['summary', 'jobs', 'skills']);
		expect(wording.jobs[0]).toEqual({
			id: 'job-a',
			bullets: ['Buchungsanwendung in React gebaut.']
		});
		expect(buildCv(facts, wording, 'de').skills).toEqual(cv.skills);
	});
	it('ask for one line more than is missing', () => {
		expect(shortenRequest(3, fresh)).toContain('about 4 printed lines');
	});
	it.each([
		['letter', 'styled', 55],
		['letter', 'brief', 95],
		['letter', 'plain', 105],
		['cv', 'styled', 55],
		['cv', 'brief', 55]
	] as const)('count the characters of a line: %s, %s', (type, template, characters) => {
		expect(shortenRequest(3, { type, template })).toContain(
			`A line holds about ${characters} characters.`
		);
	});
	it('picks letter then CV in the current language for pagesToSend, with photo only where on', () => {
		expect(pagesToSend(record, photo)).toEqual([]);
		expect(pagesToSend({ ...record, documents: fresh }, photo)).toEqual([]);

		const letterOnly: Documents = {
			...fresh,
			letter: { de: { current: letter, request: '' } }
		};
		expect(pagesToSend({ ...record, documents: letterOnly })).toEqual([
			{ type: 'letter', content: letter, language: 'de', template: 'styled' }
		]);
		expect(pagesToSend({ ...record, documents: letterOnly }, photo)).toEqual([
			{ type: 'letter', content: letter, language: 'de', template: 'styled', photo }
		]);

		const otherLanguageCv: Documents = {
			...letterOnly,
			cv: { en: { current: cv, request: '' } }
		};
		expect(
			pagesToSend({ ...record, documents: otherLanguageCv }, photo).map((p) => p.type)
		).toEqual(['letter']);

		const both: Documents = {
			...letterOnly,
			cv: { de: { current: cv, request: '' } }
		};
		const pages = pagesToSend({ ...record, documents: both }, photo);
		expect(pages.map((p) => p.type)).toEqual(['letter', 'cv']);
		expect(pages[0]).toHaveProperty('photo', photo);
		expect(pages[1]).not.toHaveProperty('photo');
		expect(pagesToSend({ ...record, documents: both })).not.toEqual(pages);
		expect(pagesToSend({ ...record, documents: both })[0]).not.toHaveProperty('photo');
	});
});
