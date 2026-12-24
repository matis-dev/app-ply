import { describe, expect, it } from 'vitest';
import { cvAnswer, facts, letterText } from '../../../tests/samples.ts';
import { POSTING_MAX } from '../schemas';
import { buildCv } from './build-cv';
import { documentTexts, factTexts, numberKeys, unknownNumbers } from './numbers';

const findUnknown = (texts: string[], known: string[], posting: string) =>
	unknownNumbers(texts, numberKeys(known), numberKeys([posting]));

describe('documentTexts', () => {
	it('returns greeting, body, and closing for a letter', () => {
		expect(documentTexts({ type: 'letter', content: letterText })).toEqual([
			letterText.greeting,
			letterText.body,
			letterText.closing
		]);
	});
	it('returns summary and all job bullets for a CV', () => {
		const cv = buildCv(facts, cvAnswer, 'de');
		expect(documentTexts({ type: 'cv', content: cv })).toEqual([
			cv.summary,
			'Buchungsanwendung in React gebaut.',
			'Maintained PHP sites.'
		]);
	});
});

describe('factTexts', () => {
	it('includes checked CV fields and leaves out contact details and job ids', () => {
		const withDigits = {
			...facts,
			title: 'Level 3 Engineer',
			summary: 'Over 4 projects.',
			contact: {
				email: 'user91@example.com',
				phone: '+49 30 777888',
				street: 'Hauptweg 55',
				city: '10115 Berlin',
				linkedin: 'alex-92',
				website: 'site93.example'
			},
			jobs: [
				{
					...facts.jobs[0],
					id: 'ab99cd88',
					start: '2021',
					bullets: ['Served 250 clinics.']
				}
			],
			education: [{ start: '2013', end: '2017', title: 'B.Sc. 101', place: 'Uni 12' }],
			skills: [{ name: 'Group 6', items: ['ES2023'] }],
			languages: { de: 'Deutsch C1', en: 'English C2' }
		};
		const known = factTexts(withDigits);
		expect(findUnknown(['3 4 2021 250 2013 2017 101 12 6 ES2023 C1 C2'], known, '')).toEqual([]);
		expect(
			findUnknown(['49 30 777888 55 10115 92 ab99cd88 user91 site93'], known, '').map(
				({ number }) => number
			)
		).toEqual(['49', '30', '777888', '55', '10115', '92', 'ab99cd88', 'user91', 'site93']);
	});
});

describe('unknownNumbers', () => {
	it('lists an unknown number with surrounding words, and omits a known one', () => {
		expect(findUnknown(['I have 8 years of experience.'], ['No digits here.'], '')).toEqual([
			{ before: 'I have ', number: '8', after: ' years of experience.', inPosting: false }
		]);
		expect(findUnknown(['I have 8 years of experience.'], ['8 years in React'], '')).toEqual([]);
	});

	it.each([
		['thousands with dot vs plain', '1.000', '1000'],
		['thousands with comma vs dot', '1,000', '1.000'],
		['thousands with space vs plain', '1 000', '1000'],
		['thousands with no-break space vs plain', '1\u00A0000', '1000'],
		['thousands with narrow space vs plain', '1\u202F000', '1000'],
		['thousands with apostrophe vs plain', "1'000", '1000'],
		['millions with dots vs plain', '1.000.000', '1000000'],
		['comma thousands and dot decimal vs dot thousands and comma decimal', '1,000.50', '1.000,5'],
		['comma thousands and dot decimal vs plain decimal', '1,000.50', '1000.5'],
		['comma decimal vs dot decimal', '4,9', '4.9'],
		['trailing zero in decimal', '4.90', '4.9'],
		['leading zero is decimal, not thousands', '0.125', '0,125'],
		['percent attached vs spaced', '20%', '20 %'],
		['hyphenated adjective', '8-jährige', '8'],
		['month and year date', '01.2022', '1 und 2022'],
		['full date', '15.01.2027', '15, 1 und 2027'],
		['date with slash matches dot date', '01/2022', '01.2022'],
		['en-dash range', '2018–2022', '2018 bis 2022'],
		['year followed by number is not thousands', 'in 2022 300 Nutzer', '2022 und 300'],
		['version number kept as written', '20.11.1', '20.11.1'],
		['trailing full stop ignored', '2022.', '2022'],
		['ordinal full stop ignored', '1. März', '1'],
		['alphanumeric case-insensitive', 'B2', 'b2'],
		['alphanumeric with internal digits', 'a11y', 'A11Y'],
		['digits with unit letter', '50k', '50K']
	])('treats equivalent spellings as known in both directions: %s', (_label, a, b) => {
		expect(findUnknown([a], [b], '')).toEqual([]);
		expect(findUnknown([b], [a], '')).toEqual([]);
	});

	it.each([
		['leading zero 0.125 is not 125', '0.125', '125', ['0.125']],
		['year 2022 before 300 is not 2022300', 'in 2022 300 Nutzer', '2022300', ['2022', '300']],
		['version 20.11.1 does not match its parts', '20.11.1', '20 11 1', ['20.11.1']],
		['version with repeated dot after three digits', '1.000.5', '1000.5', ['1.000.5']],
		['alphanumeric C1 does not match B2', 'C1', 'B2', ['C1']],
		['B2 does not make plain 2 known', '2 years', 'B2', ['2']],
		['50k does not match plain 50', '50k', '50', ['50k']],
		['range 2018–2022 flags only the missing year', '2018–2022', '2018', ['2022']],
		['slash date 01/2022 flags only the missing part', '01/2022', '2022', ['01']],
		['dot date is one entry when any part is missing', '15.01.2027', '15 und 2027', ['15.01.2027']],
		['decimal 4.9 does not match 49', '4.9', '49', ['4.9']],
		['decimal 4.90 does not match 490', '4.90', '490', ['4.90']],
		['thousands 1.000.000 does not match 1000', '1.000.000', '1000', ['1.000.000']],
		['thousands 1,000.50 does not match 1000', '1,000.50', '1000', ['1,000.50']],
		['percent 20% flagged when 20 is unknown', '20% faster', '', ['20']],
		['hyphenated 8-jährige flagged when 8 is unknown', '8-jährige Erfahrung', '', ['8']],
		['trailing full stop not included in number', 'Seit 2022.', '', ['2022']],
		['ordinal full stop not included in number', 'ab 1. März', '', ['1']]
	])('flags unknown numbers accurately: %s', (_label, text, known, expected) => {
		expect(findUnknown([text], [known], '').map(({ number }) => number)).toEqual(expected);
	});

	it('marks numbers from the posting only when every missing part is in the posting', () => {
		expect(findUnknown(['Salary: 65.000 €'], [''], 'Gehalt 65.000 bis 75.000 €')).toEqual([
			{ before: 'Salary: ', number: '65.000', after: ' €', inPosting: true }
		]);
		// Date missing 15 and 1 (2027 is known): posting has 15 only -> false.
		expect(findUnknown(['Start 15.01.2027'], ['2027'], 'Deadline 15')).toEqual([
			{ before: 'Start ', number: '15.01.2027', after: '', inPosting: false }
		]);
		// Date missing 15 and 1 (2027 is known): posting has both 15 and 01 -> true.
		expect(findUnknown(['Start 15.01.2027'], ['2027'], 'Starts 15.01.2026')).toEqual([
			{ before: 'Start ', number: '15.01.2027', after: '', inPosting: true }
		]);
	});

	it('cuts context at line ends, text boundaries, and after four words', () => {
		expect(
			findUnknown(
				['First line\nOne two three four five 8 six seven eight nine ten\nLast line'],
				[],
				''
			)
		).toEqual([
			{
				before: '… two three four five ',
				number: '8',
				after: ' six seven eight nine …',
				inPosting: false
			}
		]);
		expect(findUnknown(['One two three four 8 five six seven eight'], [], '')).toEqual([
			{
				before: 'One two three four ',
				number: '8',
				after: ' five six seven eight',
				inPosting: false
			}
		]);
		expect(findUnknown(['  (8%)  '], [], '')).toEqual([
			{ before: '(', number: '8', after: '%)', inPosting: false }
		]);
		expect(findUnknown(['  8  '], [], '')).toEqual([
			{ before: '', number: '8', after: '', inPosting: false }
		]);
	});

	it('lists each occurrence in order, and returns nothing for empty or digit-free texts', () => {
		expect(findUnknown(['8 years', '8 people'], [], '')).toEqual([
			{ before: '', number: '8', after: ' years', inPosting: false },
			{ before: '', number: '8', after: ' people', inPosting: false }
		]);
		expect(findUnknown(['', 'No digits here at all.'], ['100'], '200')).toEqual([]);
	});

	it.each([
		['letters', 'x'.repeat(POSTING_MAX)],
		['digits', '1'.repeat(POSTING_MAX)],
		['zeros after a decimal point', `1.${'0'.repeat(POSTING_MAX - 3)}1`]
	])('a posting with one endless run of %s does not freeze the page', (_label, posting) => {
		const start = performance.now();
		expect(findUnknown(['8 years'], [], posting)).toHaveLength(1);
		expect(performance.now() - start).toBeLessThan(500);
	});
});
