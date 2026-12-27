import type { PageLoad } from './$types';
import { getPhoto, getRecord, getSent } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent, depends }) => {
	depends('app-ply:records');
	if ((await parent()).storageFailed) {
		return { record: undefined, sent: undefined, photo: undefined };
	}
	const [record, sent, photo] = await Promise.all([
		getRecord(params.id),
		getSent(params.id),
		getPhoto()
	]);
	return { record, sent, photo };
};
