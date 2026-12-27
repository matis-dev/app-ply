import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageLoad } from './$types';

/** The first application in the list opens at once: a due one if there is any, otherwise the newest. Without one, the page explains itself. */
export const load: PageLoad = async ({ parent }) => {
	const [first] = (await parent()).records;
	if (first) redirect(307, resolve('/records/[id]', { id: first.id }));
};
