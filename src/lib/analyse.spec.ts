import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { analysis, record, research, settings } from '../../tests/samples.ts';
import type { Result } from './errors';
import {
	analysisSchema,
	recordSchema,
	researchSchema,
	type Analysis,
	type ApplicationRecord,
	type Research
} from './schemas';
import type { TaskName } from './server/tasks';

const post =
	vi.fn<
		(
			task: TaskName,
			body: unknown,
			schema: unknown,
			signal?: AbortSignal
		) => Promise<Result<unknown>>
	>();

vi.mock('./api', () => ({ post }));

const { analyse, analysedOn, isOutdated, replaceAnalysis, restoreAnalysis } =
	await import('./analyse');

const profile = '## Skills\nTypeScript, React, private profile details';
const posting = 'Senior Frontend Engineer (m/w/d) in Berlin.';
const otherAnalysis: Analysis = {
	...analysis,
	verdict: { recommendation: 'consider', note: 'Different verdict after profile update.' }
};
const otherResearch: Research = {
	findings: [{ text: 'Updated finding.', url: 'https://news.example/updated' }]
};

beforeEach(() => {
	post.mockReset();
	vi.useFakeTimers();
	vi.setSystemTime(new Date('2026-12-27T12:00:00.000Z'));
});

afterEach(() => {
	vi.useRealTimers();
});

describe('analyse', () => {
	it('runs search then analysis with findings, calls onanalysing between them, and records the start time', async () => {
		const events: string[] = [];
		const controller = new AbortController();
		post
			.mockImplementationOnce((task) => {
				events.push(task);
				vi.advanceTimersByTime(5_000);
				return Promise.resolve({ ok: true, data: research });
			})
			.mockImplementationOnce((task) => {
				events.push(task);
				vi.advanceTimersByTime(5_000);
				return Promise.resolve({ ok: true, data: analysis });
			});

		const result = await analyse(
			{ settings, profile, posting, lookUp: true },
			controller.signal,
			() => events.push('analysing')
		);

		expect(events).toEqual(['research', 'analysing', 'analyse']);
		expect(result).toEqual({
			ok: true,
			data: { analysis, research, analysedAt: '2026-12-27T12:00:00.000Z' }
		});
		expect(post).toHaveBeenNthCalledWith(
			1,
			'research',
			{ settings, posting },
			researchSchema,
			controller.signal
		);
		expect(post).toHaveBeenNthCalledWith(
			2,
			'analyse',
			{ settings, profile, posting, research },
			analysisSchema,
			controller.signal
		);
		expect(Object.keys(post.mock.calls[0][1] as object).sort()).toEqual(['posting', 'settings']);
		expect(JSON.stringify(post.mock.calls[0][1])).not.toContain(profile);
	});

	it('skips the search when lookUp is off', async () => {
		const onanalysing = vi.fn();
		const controller = new AbortController();
		post.mockResolvedValueOnce({ ok: true, data: analysis });

		const result = await analyse(
			{ settings, profile, posting, lookUp: false },
			controller.signal,
			onanalysing
		);

		expect(onanalysing).not.toHaveBeenCalled();
		expect(post).toHaveBeenCalledTimes(1);
		expect(post).toHaveBeenCalledWith(
			'analyse',
			{ settings, profile, posting },
			analysisSchema,
			controller.signal
		);
		expect(result).toEqual({
			ok: true,
			data: { analysis, analysedAt: '2026-12-27T12:00:00.000Z' }
		});
	});

	it('continues without findings when the search fails', async () => {
		const controller = new AbortController();
		post
			.mockResolvedValueOnce({ ok: false, code: 'timeout' })
			.mockResolvedValueOnce({ ok: true, data: analysis });

		const result = await analyse({ settings, profile, posting, lookUp: true }, controller.signal);

		expect(post).toHaveBeenCalledTimes(2);
		expect(post).toHaveBeenNthCalledWith(
			2,
			'analyse',
			{ settings, profile, posting },
			analysisSchema,
			controller.signal
		);
		expect(result).toEqual({
			ok: true,
			data: { analysis, analysedAt: '2026-12-27T12:00:00.000Z' }
		});
	});

	it('stops with cancelled without calling onanalysing or analyse when aborted during search', async () => {
		const onanalysing = vi.fn();
		const controller = new AbortController();
		post.mockImplementationOnce(() => {
			controller.abort();
			return Promise.resolve({ ok: false, code: 'cancelled' });
		});

		const result = await analyse(
			{ settings, profile, posting, lookUp: true },
			controller.signal,
			onanalysing
		);

		expect(onanalysing).not.toHaveBeenCalled();
		expect(post).toHaveBeenCalledTimes(1);
		expect(result).toEqual({ ok: false, code: 'cancelled' });
	});

	it('passes on the error code when the analysis fails', async () => {
		const controller = new AbortController();
		post.mockResolvedValueOnce({ ok: false, code: 'rate-limited' });

		const result = await analyse({ settings, profile, posting, lookUp: false }, controller.signal);

		expect(result).toEqual({ ok: false, code: 'rate-limited' });
	});
});

describe('analysedOn and isOutdated', () => {
	it('uses analysedAt when present and createdAt otherwise', () => {
		expect(analysedOn(record)).toBe(record.createdAt);
		const newer = '2026-12-20T10:00:00.000Z';
		expect(analysedOn({ ...record, analysedAt: newer })).toBe(newer);
	});

	it('marks an application outdated only when the profile is strictly newer than the analysis', () => {
		expect(isOutdated(record, undefined)).toBe(false);
		expect(isOutdated(record, { updatedAt: '2026-11-30T10:00:00.000Z' })).toBe(false);
		expect(isOutdated(record, { updatedAt: record.createdAt })).toBe(false);
		expect(isOutdated(record, { updatedAt: '2026-12-01T10:00:01.000Z' })).toBe(true);

		const reanalysed = { ...record, analysedAt: '2026-12-20T10:00:00.000Z' };
		expect(isOutdated(reanalysed, { updatedAt: '2026-12-19T10:00:00.000Z' })).toBe(false);
		expect(isOutdated(reanalysed, { updatedAt: '2026-12-20T10:00:00.000Z' })).toBe(false);
		expect(isOutdated(reanalysed, { updatedAt: '2026-12-20T10:00:01.000Z' })).toBe(true);
	});
});

describe('replaceAnalysis and restoreAnalysis', () => {
	const apply = (stored: ApplicationRecord, patch: ReturnType<typeof replaceAnalysis>) =>
		recordSchema.parse({ ...stored, ...patch });

	it.each([
		['with findings -> with findings', research, otherResearch],
		['with findings -> without findings', research, undefined],
		['without findings -> with findings', undefined, otherResearch],
		['without findings -> without findings', undefined, undefined]
	])('restores the first state for %s', (_label, beforeResearch, afterResearch) => {
		const initial = recordSchema.parse({ ...record, research: beforeResearch });
		const next = {
			analysis: otherAnalysis,
			...(afterResearch && { research: afterResearch }),
			analysedAt: '2026-12-27T12:00:00.000Z'
		};

		const replaced = apply(initial, replaceAnalysis(initial, next));
		expect(replaced.analysis).toEqual(otherAnalysis);
		expect(replaced.research).toEqual(afterResearch);
		expect(replaced.analysedAt).toBe('2026-12-27T12:00:00.000Z');
		expect(replaced.previousAnalysis).toEqual({
			analysis: initial.analysis,
			...(beforeResearch && { research: beforeResearch })
		});

		const restorePatch = restoreAnalysis(replaced);
		expect(restorePatch).toBeDefined();
		const restored = apply(replaced, restorePatch!);
		expect(restored).toEqual(initial);
	});

	it('keeps only the latest previous analysis on a second replace, and returns nothing when there is none', () => {
		const thirdAnalysis: Analysis = {
			...analysis,
			verdict: { recommendation: 'skip', note: 'Third run.' }
		};
		expect(restoreAnalysis(record)).toBeUndefined();

		const first = apply(
			record,
			replaceAnalysis(record, {
				analysis: otherAnalysis,
				analysedAt: '2026-12-20T10:00:00.000Z'
			})
		);
		const second = apply(
			first,
			replaceAnalysis(first, {
				analysis: thirdAnalysis,
				research: otherResearch,
				analysedAt: '2026-12-27T12:00:00.000Z'
			})
		);
		expect(second.previousAnalysis).toEqual({
			analysis: otherAnalysis,
			analysedAt: '2026-12-20T10:00:00.000Z'
		});

		const restored = apply(second, restoreAnalysis(second)!);
		expect(restored.analysis).toEqual(otherAnalysis);
		expect(restored.research).toBeUndefined();
		expect(restored.analysedAt).toBe('2026-12-20T10:00:00.000Z');
		expect(restored.previousAnalysis).toBeUndefined();
		expect(restoreAnalysis(restored)).toBeUndefined();
	});
});
