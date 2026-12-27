import { beforeEach, describe, expect, it, vi } from 'vitest';
import { analysis, cvAnswer, facts, letterText, photo, record } from '../../../tests/samples.ts';
import type { Result } from '../errors';
import { PDF_MAX_BYTES, type DocumentPageData, type Documents } from '../schemas';
import { buildCv } from './build-cv';
import { newDocuments } from './edit';
import type { Fit } from './fit';

const measurePage = vi.fn<(page: DocumentPageData) => Promise<Fit>>();
const postForPdf = vi.fn<(pages: DocumentPageData[]) => Promise<Result<Blob>>>();

vi.mock('./measure', () => ({ measurePage }));
vi.mock('../api', () => ({ postForPdf }));

const { makeSentFiles } = await import('./sent');

const { name, title, contact } = facts;
const letter = { name, title, contact, ...letterText };
const cv = buildCv(facts, cvAnswer, 'de');
const documents: Documents = {
	...newDocuments(analysis),
	letter: { de: { current: letter, request: '' } },
	cv: { de: { current: cv, request: '' } }
};
const withDocs = { ...record, documents };

beforeEach(() => {
	measurePage.mockReset();
	postForPdf.mockReset();
});

describe('makeSentFiles', () => {
	it('measures then prints both files one after the other with scale and readable names', async () => {
		const order: string[] = [];
		measurePage
			.mockImplementationOnce((page) => {
				order.push(`measure:${page.type}`);
				return Promise.resolve({ linesTooMany: 0, scale: 0.98, pages: 1 });
			})
			.mockImplementationOnce((page) => {
				order.push(`measure:${page.type}`);
				return Promise.resolve({ linesTooMany: 0, scale: 0.94, pages: 1 });
			});
		postForPdf
			.mockImplementationOnce(([page]) => {
				order.push(`print:${page.type}:${page.scale}`);
				return Promise.resolve({ ok: true, data: new Blob([new Uint8Array([1, 2])]) });
			})
			.mockImplementationOnce(([page]) => {
				order.push(`print:${page.type}:${page.scale}`);
				return Promise.resolve({ ok: true, data: new Blob([new Uint8Array([3, 4, 5])]) });
			});

		const result = await makeSentFiles(withDocs, photo);
		expect(order).toEqual(['measure:letter', 'measure:cv', 'print:letter:0.98', 'print:cv:0.94']);
		expect(result).toEqual({
			ok: true,
			data: [
				{
					type: 'letter',
					name: 'Alex-Mueller_Anschreiben_Nordlicht-Software-GmbH.pdf',
					bytes: new Uint8Array([1, 2])
				},
				{
					type: 'cv',
					name: 'Alex-Mueller_Lebenslauf_Nordlicht-Software-GmbH.pdf',
					bytes: new Uint8Array([3, 4, 5])
				}
			]
		});
		expect(postForPdf.mock.calls[0][0][0]).toHaveProperty('photo', photo);
		expect(postForPdf.mock.calls[1][0][0]).not.toHaveProperty('photo');
	});

	it('stops with copy-too-long before printing anything when one page is too long', async () => {
		measurePage
			.mockResolvedValueOnce({ linesTooMany: 0, scale: 1, pages: 1 })
			.mockResolvedValueOnce({ linesTooMany: 2, scale: 0.92, pages: 1 });

		expect(await makeSentFiles(withDocs)).toEqual({ ok: false, code: 'copy-too-long' });
		expect(postForPdf).not.toHaveBeenCalled();
	});

	it('returns the print error and keeps nothing when the second print fails', async () => {
		measurePage.mockResolvedValue({ linesTooMany: 0, scale: 1, pages: 1 });
		postForPdf
			.mockResolvedValueOnce({ ok: true, data: new Blob([new Uint8Array([1])]) })
			.mockResolvedValueOnce({ ok: false, code: 'chrome-missing' });

		expect(await makeSentFiles(withDocs)).toEqual({ ok: false, code: 'chrome-missing' });
	});

	it('returns render-failed when a printed file is empty or larger than PDF_MAX_BYTES', async () => {
		measurePage.mockResolvedValue({ linesTooMany: 0, scale: 1, pages: 1 });
		postForPdf.mockResolvedValueOnce({
			ok: true,
			data: new Blob([new Uint8Array(PDF_MAX_BYTES + 1)])
		});
		expect(await makeSentFiles(withDocs)).toEqual({ ok: false, code: 'render-failed' });

		postForPdf.mockResolvedValueOnce({ ok: true, data: new Blob([]) });
		expect(await makeSentFiles(withDocs)).toEqual({ ok: false, code: 'render-failed' });
	});
});
