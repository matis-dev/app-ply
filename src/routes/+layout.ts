import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { LayoutLoad } from './$types';
import { getSettings } from '#lib/storage/db.ts';

export const load: LayoutLoad = async ({ route }) => {
	const stored = await getSettings().then(
		(settings) => ({ settings, storageFailed: false }),
		() => ({ settings: undefined, storageFailed: true })
	);
	if (!stored.settings && !stored.storageFailed && route.id !== '/setup')
		redirect(307, resolve('/setup'));
	return stored;
};
