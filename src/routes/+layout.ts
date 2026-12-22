import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { LayoutLoad } from './$types';
import { getSettings } from '#lib/storage/db.ts';

// All data lives in the browser's IndexedDB, so there is nothing to render on the server.
export const ssr = false;

export const load: LayoutLoad = async ({ url }) => {
	const stored = await getSettings().then(
		(settings) => ({ settings, storageFailed: false }),
		() => ({ settings: undefined, storageFailed: true })
	);
	if (!stored.settings && !stored.storageFailed && url.pathname !== resolve('/setup'))
		redirect(307, resolve('/setup'));
	return stored;
};
