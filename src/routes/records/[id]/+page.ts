import type { PageLoad } from './$types';
import { getRecord } from '#lib/storage/db.ts';

export const load: PageLoad = async ({ params, parent }) => ({
	record: (await parent()).storageFailed ? undefined : await getRecord(params.id)
});
