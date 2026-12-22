import type { PageLoad } from './$types';
import { getCvDetails, getPhoto, getProfile, getRecord } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent }) => {
	const type = params.document;
	if ((await parent()).storageFailed) return { type };
	const [record, profile, details, photo] = await Promise.all([
		getRecord(params.id),
		getProfile(),
		getCvDetails(),
		getPhoto()
	]);
	return { type, record, profile, details, photo };
};
