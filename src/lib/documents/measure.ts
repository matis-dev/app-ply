import { flushSync, mount, unmount } from 'svelte';
import type { DocumentPageData } from '../schemas';
import DocumentPage from './DocumentPage.svelte';
import { fitPage, type Fit } from './fit';

/** Fits a page that is not on the screen. */
export async function measurePage(page: DocumentPageData): Promise<Fit> {
	const frame = document.createElement('div');
	frame.inert = true;
	frame.style.cssText = 'position: fixed; top: 0; right: 100vw; width: 210mm';
	document.body.append(frame);
	const sheet = mount(DocumentPage, { target: frame, props: { page } });
	try {
		flushSync();
		fitPage(frame, page); // Laying the text out is what starts loading its fonts.
		await document.fonts.ready;
		return fitPage(frame, page);
	} finally {
		await unmount(sheet);
		frame.remove();
	}
}
