import { describe, expect, it } from 'vitest';
import { hereIn, isHere, placeText, remoteIn, type Place } from './places';

describe('isHere', () => {
	it.each([
		'Germany',
		'Deutschland',
		'DE',
		'DEU',
		'European Union',
		'EU',
		'Europe',
		'',
		undefined,
		null
	])('accepts %j', (country) => {
		expect(isHere(country)).toBe(true);
	});
	it.each(['United States', 'US', 'UK', 'Poland', 'NL'])('rejects %j', (country) => {
		expect(isHere(country)).toBe(false);
	});
});

describe('hereIn', () => {
	it.each([
		['Munich, Germany', true],
		['New York, US, New York', false],
		['Wilmington, DE, United States', false],
		['Remote, Germany, Berlin', true],
		['Permanent remote (Poland)', false],
		['Germany; Spain', true],
		['Headquarter', undefined],
		['Remote - EU', true],
		['Remote - Europe', true],
		['Remote / EMEA', true],
		['Remote (DACH)', true],
		['Berlin, Deutschland', true],
		['Remote - Europa', true],
		['Warschau, Polen', false],
		['Wien, Österreich', false],
		['Zürich, Schweiz', false],
		['New York, Vereinigte Staaten', false],
		['London, UK', false],
		['Remote - US or Germany', true],
		['Remote - US or Canada', false],
		['', undefined]
	])('%j → %s', (text, expected) => {
		expect(hereIn(text)).toBe(expected);
	});
});

describe('placeText', () => {
	it('puts local places first, removes duplicates, and trims past three', () => {
		const places: Place[] = [
			{ name: 'London, UK', here: false },
			{ name: 'Berlin', here: true },
			{ name: 'Berlin', here: true },
			{ name: 'Munich', here: true },
			{ name: 'Hamburg', here: true },
			{ name: '', here: true }
		];
		expect(placeText(places)).toBe('Berlin; Munich; Hamburg; …');
		expect(placeText(places.slice(0, 2))).toBe('Berlin; London, UK');
	});
});

describe('remoteIn', () => {
	const named = (...names: string[]): Place[] => names.map((name) => ({ name, here: true }));

	it('tells full, partial, and unknown from the word remote in the places', () => {
		expect(remoteIn(named('Remote, Germany'))).toBe('full');
		expect(remoteIn(named('Remote - EU', 'Permanent remote (Germany)'))).toBe('full');
		expect(remoteIn(named('Remote, Germany', 'Berlin Office'))).toBe('partial');
		expect(remoteIn(named('Berlin Office', 'Munich Office'))).toBe('unknown');
		expect(remoteIn(named(''))).toBe('unknown');
		expect(remoteIn([])).toBe('unknown');
	});
});
