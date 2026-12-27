import { post } from './api';
import { fail, type Result } from './errors';
import {
	analysisSchema,
	researchSchema,
	type Analysis,
	type ApplicationRecord,
	type Profile,
	type Research,
	type Settings
} from './schemas';
import type { RecordChange } from './storage/db';

export type Analysed = {
	analysis: Analysis;
	research?: Research;
	analysedAt: string;
};

export type AnalyseInput = {
	settings: Settings;
	profile: string;
	posting: string;
	lookUp: boolean;
};

/**
 * Optionally looks up the company on the web, then analyses the posting against the profile.
 * A failed web search is not a failure. Never saves: callers decide whether to create or update.
 */
export async function analyse(
	{ settings, profile, posting, lookUp }: AnalyseInput,
	signal: AbortSignal,
	onanalysing?: () => void
): Promise<Result<Analysed>> {
	const analysedAt = new Date().toISOString();
	let research: Research | undefined;
	if (lookUp) {
		// The search run may use the web, so it must never receive the profile.
		const found = await post('research', { settings, posting }, researchSchema, signal);
		if (signal.aborted) return fail('cancelled');
		onanalysing?.();
		if (found.ok) research = found.data;
	}
	const reply = await post(
		'analyse',
		{ settings, profile, posting, ...(research && { research }) },
		analysisSchema,
		signal
	);
	if (!reply.ok) return reply;
	return {
		ok: true,
		data: {
			analysis: reply.data,
			...(research && { research }),
			analysedAt
		}
	};
}

/** When the current analysis was started. Falls back to `createdAt` for older records. */
export const analysedOn = ({
	analysedAt,
	createdAt
}: Pick<ApplicationRecord, 'createdAt' | 'analysedAt'>) => analysedAt ?? createdAt;

/** True when the profile was saved after the current analysis was started. */
export const isOutdated = (
	record: Pick<ApplicationRecord, 'createdAt' | 'analysedAt'>,
	profile?: Pick<Profile, 'updatedAt'>
) => !!profile && profile.updatedAt > analysedOn(record);

/** Replaces the analysis and keeps the previous one for a single step of undo. */
export function replaceAnalysis(stored: ApplicationRecord, next: Analysed): RecordChange {
	return {
		analysis: next.analysis,
		research: next.research,
		analysedAt: next.analysedAt,
		previousAnalysis: {
			analysis: stored.analysis,
			...(stored.research && { research: stored.research }),
			...(stored.analysedAt && { analysedAt: stored.analysedAt })
		}
	};
}

/** Restores the previous analysis and clears the undo slot. Returns nothing when there is none. */
export function restoreAnalysis(stored: ApplicationRecord): RecordChange | undefined {
	const previous = stored.previousAnalysis;
	if (!previous) return undefined;
	return {
		analysis: previous.analysis,
		research: previous.research,
		analysedAt: previous.analysedAt,
		previousAnalysis: undefined
	};
}
