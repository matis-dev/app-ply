import type { PageLoad } from './$types';
import { getCvDetails, getProfile, getRecord } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent }) => {
	if ((await parent()).storageFailed) return {};
	const [record, profile, details] = await Promise.all([
		getRecord(params.id),
		getProfile(),
		getCvDetails()
	]);
	return { record, profile, details };
};
