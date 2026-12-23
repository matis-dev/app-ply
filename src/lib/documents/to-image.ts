import type { getDocument } from 'pdfjs-dist';
import { fail, type Result } from '../errors';

const DOTS_PER_INCH = 200;

/** Draws the finished PDF, so the image always shows exactly the same pages, one below the other. */
export async function toImage(
	pdf: Blob,
	type: 'png' | 'jpeg',
	open: typeof getDocument
): Promise<Result<Blob>> {
	const task = open({ data: new Uint8Array(await pdf.arrayBuffer()) });
	try {
		const pdfFile = await task.promise;
		const sheets: OffscreenCanvas[] = [];
		for (let number = 1; number <= pdfFile.numPages; number++) {
			const page = await pdfFile.getPage(number);
			const viewport = page.getViewport({ scale: DOTS_PER_INCH / 72 });
			const canvas = new OffscreenCanvas(Math.round(viewport.width), Math.round(viewport.height));
			// pdf.js only draws on this context; its types name the on-page kind.
			const canvasContext = canvas.getContext('2d') as unknown as CanvasRenderingContext2D;
			await page.render({ canvas: null, canvasContext, viewport }).promise;
			sheets.push(canvas);
		}
		const { width, height } = sheets[0];
		const image = new OffscreenCanvas(width, height * sheets.length);
		const context = image.getContext('2d')!;
		sheets.forEach((sheet, index) => context.drawImage(sheet, 0, height * index));
		return { ok: true, data: await image.convertToBlob({ type: `image/${type}`, quality: 0.92 }) };
	} catch {
		return fail('render-failed');
	} finally {
		await task.destroy();
	}
}
