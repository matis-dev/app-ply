import type { PageLoad } from './$types';
import { getDraft, getProfile } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ parent }) => {
	if ((await parent()).storageFailed) return { profile: undefined, draft: undefined };
	const [profile, draft] = await Promise.all([getProfile(), getDraft()]);
	return { profile, draft };
};
