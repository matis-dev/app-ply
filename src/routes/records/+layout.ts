import type { LayoutLoad } from './$types';
import { dueFirst } from '#lib/follow-up.ts';
import { listRecords } from '#lib/storage/db.ts';

export const load: LayoutLoad = async ({ parent, depends }) => {
	depends('app-ply:records');
	if ((await parent()).storageFailed) return { records: [], unreadable: 0 };
	const { records, unreadable } = await listRecords();
	return { records: dueFirst(records), unreadable };
};
