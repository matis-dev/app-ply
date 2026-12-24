import type { PageLoad } from './$types';
import {
	getCompareJobs,
	getCvDetails,
	getDismissedJobs,
	getJobCriteria,
	getJobList,
	getProfile
} from '#lib/storage/db.ts';

/** Does not read which job is open, so opening one loads nothing again. */
export const load: PageLoad = async ({ parent }) => {
	if ((await parent()).storageFailed)
		return {
			profile: undefined,
			details: undefined,
			criteria: undefined,
			compare: false,
			list: undefined,
			dismissed: []
		};
	const [profile, details, criteria, compare, list, dismissed] = await Promise.all([
		getProfile(),
		getCvDetails(),
		getJobCriteria(),
		getCompareJobs(),
		getJobList(),
		getDismissedJobs()
	]);
	return { profile, details, criteria, compare, list, dismissed };
};
