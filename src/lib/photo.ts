import { toBase64 } from './base64';
import { fail, type Result } from './errors';
import { photoSchema } from './schemas';

const TYPES = ['image/png', 'image/jpeg', 'image/webp'];
const MAX_BYTES = 15_000_000;
/** Enough for 300 dots per inch at the size the letter prints it. */
const MAX_SIDE = 1000;

const toDataUrl = async (blob: Blob) =>
	`data:${blob.type};base64,${toBase64(new Uint8Array(await blob.arrayBuffer()))}`;

/** Draws the photo again at print size, which also drops hidden data such as the location. */
export async function readPhoto(file: Blob): Promise<Result<string>> {
	if (!TYPES.includes(file.type) || file.size > MAX_BYTES) return fail('photo-unreadable');
	try {
		const image = await createImageBitmap(file);
		const scale = Math.min(1, MAX_SIDE / Math.max(image.width, image.height));
		const canvas = new OffscreenCanvas(
			Math.max(1, Math.round(image.width * scale)),
			Math.max(1, Math.round(image.height * scale))
		);
		const context = canvas.getContext('2d')!;
		// JPEG has no transparency; without a white ground, transparent edges turn black.
		context.fillStyle = '#ffffff';
		context.fillRect(0, 0, canvas.width, canvas.height);
		context.drawImage(image, 0, 0, canvas.width, canvas.height);
		const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.92 });
		return { ok: true, data: photoSchema.parse(await toDataUrl(blob)) };
	} catch {
		return fail('photo-unreadable');
	}
}
