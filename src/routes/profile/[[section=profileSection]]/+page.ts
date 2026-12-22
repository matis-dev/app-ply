import type { PageLoad } from './$types';
import { getCvDetails, getPhoto, getProfile } from '#lib/storage/db.ts';

/** Does not read the section, so moving between sections loads nothing again. */
export const load: PageLoad = async () => {
	const [profile, details, photo] = await Promise.all([getProfile(), getCvDetails(), getPhoto()]);
	return { profile, details, photo };
};
