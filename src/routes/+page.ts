import type { PageLoad } from './$types';
import { getDraft, getLookUpCompany, getProfile } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ parent }) => {
	if ((await parent()).storageFailed)
		return { profile: undefined, draft: undefined, lookUpCompany: true };
	const [profile, draft, lookUpCompany] = await Promise.all([
		getProfile(),
		getDraft(),
		getLookUpCompany()
	]);
	return { profile, draft, lookUpCompany };
};
