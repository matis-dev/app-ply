import type { PageLoad } from './$types';
import { knownJobs } from '#lib/jobs.ts';
import {
	getCompanies,
	getCompareJobs,
	getCvDetails,
	getDismissedJobs,
	getJobCriteria,
	getJobList,
	getKnownJobs,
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
			dismissed: [],
			known: knownJobs([]),
			companies: []
		};
	const [profile, details, criteria, compare, list, dismissed, known, companies] =
		await Promise.all([
			getProfile(),
			getCvDetails(),
			getJobCriteria(),
			getCompareJobs(),
			getJobList(),
			getDismissedJobs(),
			getKnownJobs(),
			getCompanies()
		]);
	return { profile, details, criteria, compare, list, dismissed, known, companies };
};
