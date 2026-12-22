import type { LayoutLoad } from './$types';
import { isBackupDue, listRecords } from '#lib/storage/db.ts';

export const load: LayoutLoad = async ({ parent, depends }) => {
	depends('apply:records');
	if ((await parent()).storageFailed) return { records: [], unreadable: 0, backupDue: false };
	return { ...(await listRecords()), backupDue: await isBackupDue() };
};
