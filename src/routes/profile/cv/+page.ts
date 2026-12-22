import type { PageLoad } from './$types';
import { getCvDetails, getPhoto, getProfile } from '#lib/storage/db.ts';

export const load: PageLoad = async () => ({
	profile: await getProfile(),
	details: await getCvDetails(),
	photo: await getPhoto()
});
