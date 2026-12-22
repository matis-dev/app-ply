import { describe, expect, it } from 'vitest';
import { facts } from '../../tests/samples';
import { changedSections } from './sections';

describe('unsaved sections', () => {
	it('names none when everything is saved', () => {
		expect(changedSections(structuredClone(facts), facts)).toEqual([]);
		expect(changedSections()).toEqual([]);
	});
	it('names the sections that differ from what is saved', () => {
		const changed = { ...facts, title: 'Architect', languages: { de: 'Deutsch', en: 'German' } };
		expect(changedSections(changed, facts)).toEqual(['person', 'skills']);
	});
	it('names every section of details that were never saved', () => {
		const all = ['person', 'contact', 'jobs', 'education', 'skills'];
		expect(changedSections(facts)).toEqual(all);
	});
});
