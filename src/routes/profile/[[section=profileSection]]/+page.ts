import type { PageLoad } from './$types';
import { getCvDetails, getLength, getPhoto, getProfile, getTemplate } from '#lib/storage/db.ts';

/** Does not read the section, so moving between sections loads nothing again. */
export const load: PageLoad = async () => {
	const [profile, details, photo, template, length] = await Promise.all([
		getProfile(),
		getCvDetails(),
		getPhoto(),
		getTemplate(),
		getLength()
	]);
	return { profile, details, photo, template, length };
};
