import { scales, type DocumentPageData } from '../schemas';

export type Fit = {
	/** Zero when everything fits. A CV that may have more pages always does. */
	linesTooMany: number;
	/** The type size that was needed for it. */
	scale: (typeof scales)[number];
	pages: number;
};
/** One millimetre in CSS pixels. */
export const MM = 96 / 25.4;

function linesMissing(frame: HTMLElement, scale: number) {
	const extra = [...frame.querySelectorAll<HTMLElement>('[data-fit]')].map((area) => {
		const missing = area.scrollHeight - area.clientHeight;
		const line = parseFloat(getComputedStyle(area).lineHeight) * scale;
		return missing > 1 ? Math.ceil(missing / line) : 0;
	});
	return Math.max(0, ...extra);
}

/** Makes the type of the page in `frame` just small enough, and says whether that was enough. */
export function fitPage(frame: HTMLElement, page: DocumentPageData): Fit {
	frame.style.setProperty('--fit', '1');
	if (page.type === 'cv' && page.length === 'more') {
		const height = frame.querySelector('article')!.offsetHeight;
		return { linesTooMany: 0, scale: 1, pages: Math.max(1, Math.round(height / (297 * MM))) };
	}
	let result: Fit = { linesTooMany: 0, scale: 1, pages: 1 };
	for (const scale of scales) {
		frame.style.setProperty('--fit', String(scale));
		result = { linesTooMany: linesMissing(frame, scale), scale, pages: 1 };
		if (!result.linesTooMany) break;
	}
	return result;
}
