import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

/** The newest application opens at once. Without one, the page explains itself. */
export const load: PageLoad = async ({ parent }) => {
	const [newest] = (await parent()).records;
	if (newest) redirect(307, resolve('/records/[id]', { id: newest.id }));
};
