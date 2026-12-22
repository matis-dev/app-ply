import { describe, expect, it } from 'vitest';
import { cvAnswer, facts, letterText, record } from '../../tests/samples';
import { buildCv } from './documents/build-cv';
import { newDocuments } from './documents/edit';
import { documentsReady, nextStep } from './next-step';
import type { Documents } from './schemas';

const letter = { current: { ...facts, ...letterText }, request: '' } as unknown as NonNullable<
	Documents['letter']['de']
>;
const cv = { current: buildCv(facts, cvAnswer, 'en'), request: '' };
const withDocuments = (change: Partial<Documents>) => ({
	...record,
	documents: { ...newDocuments(record.analysis), ...change }
});

describe('the next step for an application', () => {
	it('starts with the letter when nothing is written', () => {
		expect(documentsReady(record)).toBe('none');
		expect(nextStep(record)).toBe('letter');
		expect(nextStep(withDocuments({}))).toBe('letter');
	});
	it('goes on to the CV once there is a letter in either language', () => {
		for (const language of ['de', 'en']) {
			const application = withDocuments({ letter: { [language]: letter } });
			expect(documentsReady(application)).toBe('letter');
			expect(nextStep(application)).toBe('cv');
		}
	});
	it('still asks for the letter when only the CV is written', () => {
		const application = withDocuments({ cv: { en: cv } });
		expect(documentsReady(application)).toBe('cv');
		expect(nextStep(application)).toBe('letter');
	});
	it('is sending once both are written, also in different languages', () => {
		const application = withDocuments({ letter: { de: letter }, cv: { en: cv } });
		expect(documentsReady(application)).toBe('both');
		expect(nextStep(application)).toBe('send');
	});
	it('is done after applying, whatever is written', () => {
		expect(nextStep({ ...record, status: 'applied' })).toBe('done');
	});
});
