import { describe, expect, it } from 'vitest';
import { analysis, record, settings } from '../../tests/samples.ts';
import { analysisSchema, httpUrl, POSTING_MAX, recordSchema, settingsSchema } from './schemas';

describe('schemas', () => {
	it('accepts a complete record, with or without a link', () => {
		expect(recordSchema.safeParse(record).success).toBe(true);
		expect(recordSchema.safeParse({ ...record, url: undefined }).success).toBe(true);
	});
	it('rejects a missing field, an extra key, and an over-long text', () => {
		expect(analysisSchema.safeParse({ ...analysis, role: undefined }).success).toBe(false);
		expect(analysisSchema.safeParse({ ...analysis, html: '<b>' }).success).toBe(false);
		const postingText = 'x'.repeat(POSTING_MAX + 1);
		expect(recordSchema.safeParse({ ...record, postingText }).success).toBe(false);
	});
	it('rejects a model name that is really a command-line flag', () => {
		expect(settingsSchema.safeParse({ ...settings, model: '--tools=default' }).success).toBe(false);
	});
	it.each(['javascript:alert(1)', 'data:text/html,x', 'file:///etc/passwd', 'jobs.example'])(
		'rejects %s as a record link',
		(url) => expect(httpUrl.safeParse(url).success).toBe(false)
	);
});
