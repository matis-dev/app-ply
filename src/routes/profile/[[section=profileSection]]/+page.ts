import type { PageLoad } from './$types';
import {
	getCertificates,
	getCvDetails,
	getLength,
	getPhoto,
	getProfile,
	getTemplate
} from '#lib/storage/db.ts';

/** Does not read the section, so moving between sections loads nothing again. */
export const load: PageLoad = async () => {
	const [profile, details, photo, template, length, certificates] = await Promise.all([
		getProfile(),
		getCvDetails(),
		getPhoto(),
		getTemplate(),
		getLength(),
		getCertificates()
	]);
	return { profile, details, photo, template, length, certificates };
};
