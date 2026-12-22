import type { PageLoad } from './$types';
import { getCvDetails, getPhoto, getProfile, getRecord } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent }) => {
	if ((await parent()).storageFailed) return {};
	return {
		record: await getRecord(params.id),
		profile: await getProfile(),
		details: await getCvDetails(),
		photo: await getPhoto()
	};
};
