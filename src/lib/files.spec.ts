import type { getDocument } from 'pdfjs-dist';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { toImage } from './documents/to-image';
import { download } from './download';
import { readPhoto } from './photo';

const sizes: [number, number][] = [];
const steps: string[] = [];
class FakeCanvas {
	constructor(
		public width: number,
		public height: number
	) {
		sizes.push([width, height]);
	}
	getContext = () => {
		const context = {
			fillStyle: '',
			fillRect: (x: number, y: number, w: number, h: number) =>
				steps.push(`fill:${context.fillStyle}:${x},${y},${w},${h}`),
			drawImage: () => steps.push('draw')
		};
		return context;
	};
	convertToBlob = ({ type }: { type: string }) => Promise.resolve(new Blob(['image'], { type }));
}
const image = (width: number, height: number) =>
	vi.stubGlobal('createImageBitmap', () => Promise.resolve({ width, height }));

beforeEach(() => {
	sizes.length = 0;
	steps.length = 0;
	vi.stubGlobal('OffscreenCanvas', FakeCanvas);
});
afterEach(() => vi.unstubAllGlobals());

describe('readPhoto', () => {
	const png = new Blob(['x'], { type: 'image/png' });
	const refused = { ok: false, code: 'photo-unreadable' };

	it('draws the photo onto white as a JPEG, no larger than print needs', async () => {
		image(4000, 3000);
		expect(await readPhoto(png)).toEqual({
			ok: true,
			data: `data:image/jpeg;base64,${btoa('image')}`
		});
		expect(steps).toEqual(['fill:#ffffff:0,0,1000,750', 'draw']);
		image(300, 200);
		await readPhoto(png);
		expect(sizes).toEqual([
			[1000, 750],
			[300, 200]
		]);
	});
	it('refuses another type, a huge file, and a broken one', async () => {
		image(10, 10);
		expect(await readPhoto(new Blob(['<svg/>'], { type: 'image/svg+xml' }))).toEqual(refused);
		expect(await readPhoto({ type: 'image/png', size: 15_000_001 } as Blob)).toEqual(refused);
		vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('broken')));
		expect(await readPhoto(png)).toEqual(refused);
	});
});

describe('toImage', () => {
	const destroy = vi.fn(() => Promise.resolve());
	const open = (render: () => Promise<void>, numPages = 1) =>
		vi.fn(() => ({
			destroy,
			promise: Promise.resolve({
				numPages,
				getPage: () =>
					Promise.resolve({
						getViewport: ({ scale }: { scale: number }) => ({
							width: 595 * scale,
							height: 842 * scale
						}),
						render: () => ({ promise: render() })
					})
			})
		})) as unknown as typeof getDocument;

	it('gives the page as an A4 image of the chosen type', async () => {
		const result = await toImage(
			new Blob(['%PDF']),
			'jpeg',
			open(() => Promise.resolve())
		);
		expect(result.ok && result.data.type).toBe('image/jpeg');
		expect(sizes.at(-1)).toEqual([1653, 2339]);
	});
	it('puts several pages below each other', async () => {
		const pdf = open(() => Promise.resolve(), 2);
		expect((await toImage(new Blob(['%PDF']), 'png', pdf)).ok).toBe(true);
		expect(sizes.at(-1)).toEqual([1653, 4678]);
	});
	it('reports a page that cannot be drawn, and still closes the file', async () => {
		destroy.mockClear();
		const broken = open(() => Promise.reject(new Error('no')));
		expect(await toImage(new Blob(['']), 'png', broken)).toEqual({
			ok: false,
			code: 'render-failed'
		});
		expect(destroy).toHaveBeenCalledOnce();
	});
});

it('downloads under the given name, then frees the memory', () => {
	vi.useFakeTimers();
	const link = { click: vi.fn(), href: '', download: '' };
	vi.stubGlobal('document', { createElement: () => link });
	const revoke = vi.spyOn(URL, 'revokeObjectURL');
	download(new Blob(['x']), 'letter.pdf');
	expect(link.click).toHaveBeenCalledOnce();
	expect(link.download).toBe('letter.pdf');
	expect(link.href).toMatch(/^blob:/);
	vi.runAllTimers();
	expect(revoke).toHaveBeenCalledWith(link.href);
	vi.useRealTimers();
});
