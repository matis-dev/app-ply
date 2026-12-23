import { afterEach, describe, expect, it, vi } from 'vitest';
import { fullCv, fullLetter } from '../../../tests/long.ts';
import type { DocumentPageData } from '../schemas';
import { fitPage } from './fit';

const base = { language: 'en', template: 'styled' } as const;
const letter: DocumentPageData = { type: 'letter', content: fullLetter, ...base };
const cv: DocumentPageData = { type: 'cv', content: fullCv, ...base };

type Area = { room: number; needs: Record<string, number> };
/** Stands for a page that a browser has laid out: how high each text is at each type size. */
function laidOut(areas: Area[], pageHeight = 1123) {
	const sizes: string[] = [];
	vi.stubGlobal('getComputedStyle', () => ({ lineHeight: '20px' }));
	const frame = {
		style: { setProperty: (_: string, value: string) => sizes.push(value) },
		querySelector: () => ({ offsetHeight: pageHeight }),
		querySelectorAll: () =>
			areas.map(({ room, needs }) => ({ clientHeight: room, scrollHeight: needs[sizes.at(-1)!] }))
	};
	return { frame: frame as unknown as HTMLElement, sizes };
}

afterEach(() => vi.unstubAllGlobals());

describe('fitPage', () => {
	it('leaves the type alone when everything fits', () => {
		const { frame, sizes } = laidOut([{ room: 1000, needs: { 1: 1000 } }]);
		expect(fitPage(frame, letter)).toEqual({ linesTooMany: 0, scale: 1, pages: 1 });
		expect(sizes.at(-1)).toBe('1');
	});
	it('does not count one pixel, which is only rounding', () => {
		const { frame } = laidOut([{ room: 1000, needs: { 1: 1001 } }]);
		expect(fitPage(frame, cv)).toEqual({ linesTooMany: 0, scale: 1, pages: 1 });
	});
	it('stops at the first type size at which every column fits', () => {
		const { frame, sizes } = laidOut([
			{ room: 1000, needs: { 1: 1030, 0.98: 1010, 0.96: 990 } },
			{ room: 500, needs: { 1: 540, 0.98: 530, 0.96: 520, 0.94: 500 } },
			{ room: 1000, needs: { 1: 900, 0.98: 880, 0.96: 860, 0.94: 840 } }
		]);
		// The first column needs nothing smaller than 0.96, and the second one decides.
		expect(fitPage(frame, { ...cv, length: 'one' })).toMatchObject({
			linesTooMany: 0,
			scale: 0.94
		});
		expect(sizes.at(-1)).toBe('0.94');
	});
	it('counts the lines that are too many at the smallest type size', () => {
		const needs = { 1: 1140, 0.98: 1120, 0.96: 1100, 0.94: 1080, 0.92: 1050 };
		const { frame } = laidOut([
			{ room: 1000, needs },
			{ room: 1100, needs }
		]);
		// 50 pixels are missing, and a line of 20 is 18.4 high at this size: 2.7 lines.
		expect(fitPage(frame, letter)).toEqual({ linesTooMany: 3, scale: 0.92, pages: 1 });
	});
	it('counts the pages of a CV that may have more, at full type size', () => {
		const { frame, sizes } = laidOut([{ room: 10, needs: { 1: 9999 } }], 3368);
		const more: DocumentPageData = { ...cv, length: 'more' };
		expect(fitPage(frame, more)).toEqual({ linesTooMany: 0, scale: 1, pages: 3 });
		expect(sizes).toEqual(['1']);
		expect(fitPage(laidOut([], 0).frame, more).pages).toBe(1);
	});
});
