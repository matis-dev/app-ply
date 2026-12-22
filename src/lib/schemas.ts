import { z } from 'zod';
import { providers } from './providers';

export const POSTING_MAX = 60_000;
export const PROFILE_MAX = 40_000;
export const SOURCE_MAX = 100_000;

const short = z.string().max(300);
const long = z.string().max(3000);

/** http(s) only: the value ends up in a link, so `javascript:` must never pass. */
export const httpUrl = z.url({ protocol: /^https?$/ }).max(4000);

export const settingsSchema = z.strictObject({
	provider: z.literal('claude'),
	model: z.enum(providers.claude.models),
	effort: z.enum(providers.claude.efforts)
});
export type Settings = z.infer<typeof settingsSchema>;

export const profileSchema = z.strictObject({
	markdown: z.string().trim().min(1).max(PROFILE_MAX),
	updatedAt: z.iso.datetime()
});
export type Profile = z.infer<typeof profileSchema>;

export const analysisSchema = z.strictObject({
	company: z.strictObject({ name: short, summary: long }),
	role: z.strictObject({
		title: short,
		location: short,
		schedule: short,
		focus: z.array(long).max(12),
		stack: z.array(short).max(40)
	}),
	fit: z.strictObject({
		strengths: z.array(z.strictObject({ point: long, evidence: long })).max(12),
		hurdles: z.array(z.strictObject({ point: long, detail: long })).max(12)
	}),
	language: z.strictObject({ posting: short, recommended: short, reason: long }),
	verdict: z.strictObject({ recommendation: z.enum(['apply', 'consider', 'skip']), note: long })
});
export type Analysis = z.infer<typeof analysisSchema>;

export const builtProfileSchema = z.strictObject({ markdown: z.string().min(1).max(PROFILE_MAX) });

export const recordSchema = z.strictObject({
	id: z.uuid(),
	createdAt: z.iso.datetime(),
	status: z.literal('considering'),
	url: httpUrl.optional(),
	postingText: z.string().min(1).max(POSTING_MAX),
	analysis: analysisSchema
});
export type ApplicationRecord = z.infer<typeof recordSchema>;

/** `running` stays true when the tab closes mid-analysis, which is how a return visit knows. */
export const draftSchema = z.strictObject({
	url: z.string().max(4000),
	text: z.string().max(POSTING_MAX),
	running: z.boolean()
});
export type Draft = z.infer<typeof draftSchema>;

export const profileRequest = z.strictObject({
	settings: settingsSchema,
	sourceText: z.string().trim().min(1).max(SOURCE_MAX)
});

export const analyseRequest = z.strictObject({
	settings: settingsSchema,
	profile: z.string().trim().min(1).max(PROFILE_MAX),
	posting: z.string().trim().min(1).max(POSTING_MAX)
});

export const fetchRequest = z.strictObject({ url: z.string().max(4000) });
export const checkRequest = z.strictObject({ provider: settingsSchema.shape.provider });
