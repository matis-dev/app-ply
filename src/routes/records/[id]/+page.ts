import type { PageLoad } from './$types';
import { getLookUpCompany, getPhoto, getProfile, getRecord, getSent } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent, depends }) => {
	depends('app-ply:records');
	if ((await parent()).storageFailed) {
		return {
			record: undefined,
			sent: undefined,
			photo: undefined,
			profile: undefined,
			lookUpCompany: true
		};
	}
	const [record, sent, photo, profile, lookUpCompany] = await Promise.all([
		getRecord(params.id),
		getSent(params.id),
		getPhoto(),
		getProfile(),
		getLookUpCompany()
	]);
	return { record, sent, photo, profile, lookUpCompany };
};
