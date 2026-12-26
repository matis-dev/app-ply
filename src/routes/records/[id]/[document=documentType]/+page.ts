import type { PageLoad } from './$types';
import {
	getCertificates,
	getCvDetails,
	getLength,
	getPhoto,
	getProfile,
	getRecord,
	getTemplate
} from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent }) => {
	const type = params.document;
	if ((await parent()).storageFailed) return { type };
	const [record, profile, details, photo, template, length, certificates] = await Promise.all([
		getRecord(params.id),
		getProfile(),
		getCvDetails(),
		getPhoto(),
		getTemplate(),
		getLength(),
		getCertificates()
	]);
	return { type, record, profile, details, photo, template, length, certificates };
};
