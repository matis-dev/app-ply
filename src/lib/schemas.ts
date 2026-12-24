import { z } from 'zod';
import { providerIds, providers, type ProviderId } from './providers';
import { templateIds } from './templates';

export const POSTING_MAX = 60_000;
export const PROFILE_MAX = 40_000;
export const SOURCE_MAX = 100_000;
export const REQUEST_MAX = 2000;
export const PHOTO_MAX = 3_000_000;

const short = z.string().max(300);
const long = z.string().max(3000);

/** http(s) only: the value ends up in a link, so `javascript:` must never pass. */
export const httpUrl = z.url({ protocol: /^https?$/ }).max(4000);

/** One shape per provider, so a model never ends up with the wrong tool. */
export const settingsSchema = z.discriminatedUnion('provider', [
	z.strictObject({
		provider: z.literal('claude'),
		model: z.enum(providers.claude.models),
		effort: z.enum(providers.claude.efforts)
	}),
	z.strictObject({
		provider: z.literal('gemini'),
		model: z.enum(providers.gemini.models),
		effort: z.enum(providers.gemini.efforts)
	})
]);
export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings = (provider: ProviderId): Settings =>
	settingsSchema.parse({
		provider,
		model: providers[provider].defaultModel,
		effort: providers[provider].defaultEffort
	});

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

/** What the web says about a company. An empty list means that nothing certain was found. */
export const researchSchema = z.strictObject({
	findings: z.array(z.strictObject({ text: long, url: httpUrl })).max(8)
});
export type Research = z.infer<typeof researchSchema>;

export const builtProfileSchema = z.strictObject({ markdown: z.string().min(1).max(PROFILE_MAX) });

export const languages = ['de', 'en'] as const;
export type Language = (typeof languages)[number];
const languageSchema = z.enum(languages);

/** Image data only. SVG is left out on purpose: it can carry scripts and links. */
export const photoSchema = z
	.string()
	.max(PHOTO_MAX)
	.regex(/^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/);

const personSchema = z.strictObject({
	name: short,
	title: short,
	contact: z.strictObject({
		email: short,
		phone: short,
		street: short,
		city: short,
		linkedin: short,
		website: short
	})
});
/** No `end` means the job or course is still going on. */
const period = { start: short, end: short.optional() };
const jobFacts = z.strictObject({ ...period, title: short, employer: short, place: short });
const bullets = z.array(z.string().max(500)).max(20);
const jobSchema = jobFacts.extend({ id: short, bullets });
const skillGroups = z.array(z.strictObject({ name: short, items: z.array(short).max(60) })).max(6);
const educationSchema = z.array(z.strictObject({ ...period, title: short, place: short })).max(10);

/** Everything a CV states as fact. The owner checks it once; tailoring never changes it. */
export const cvFactsSchema = personSchema.extend({
	summary: long,
	jobs: z.array(jobSchema).max(20),
	education: educationSchema,
	skills: skillGroups,
	languages: z.strictObject({ de: short, en: short })
});
export type CvFacts = z.infer<typeof cvFactsSchema>;
export const cvDetailsSchema = z.strictObject({
	facts: cvFactsSchema,
	updatedAt: z.iso.datetime()
});
export type CvDetails = z.infer<typeof cvDetailsSchema>;

/** What the AI returns when it reads the profile. Ids are ours, so it is not asked for them. */
export const cvFactsReply = cvFactsSchema.extend({
	jobs: z.array(jobFacts.extend({ bullets })).max(20)
});
/** What the AI returns for one posting: wording and order, never employers, titles, or dates. */
export const cvReply = z.strictObject({
	summary: long,
	jobs: z.array(z.strictObject({ id: short, bullets })).max(20),
	skills: z.array(short).max(200)
});
export type CvReply = z.infer<typeof cvReply>;
export const letterReply = z.strictObject({
	greeting: short,
	body: z.string().max(6000),
	closing: short
});
export type LetterText = z.infer<typeof letterReply>;

const letterContent = personSchema.extend(letterReply.shape);
export type LetterContent = z.infer<typeof letterContent>;
const cvContent = cvFactsSchema.extend({ languages: short });
export type CvContent = z.infer<typeof cvContent>;

export const templateSchema = z.enum(templateIds);
/** A letter is always one page. */
export const cvLengths = ['one', 'more'] as const;
export type CvLength = (typeof cvLengths)[number];
export const lengthSchema = z.enum(cvLengths);
/** How much smaller the type may get to make a text fit one page, tried in this order. */
export const scales = [1, 0.98, 0.96, 0.94, 0.92] as const;
const pageBase = {
	language: languageSchema,
	template: templateSchema,
	scale: z.literal(scales).optional(),
	photo: photoSchema.optional()
};
/** One printable page: the preview and the PDF are both drawn from this. */
export const pageSchema = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('letter'), content: letterContent, ...pageBase }),
	z.strictObject({
		type: z.literal('cv'),
		content: cvContent,
		/** Without it, one page. */
		length: lengthSchema.optional(),
		...pageBase
	})
]);
export type DocumentPageData = z.infer<typeof pageSchema>;
export type DocumentType = DocumentPageData['type'];

/** `previous` is one step of undo; `request` is the change the owner is still typing. */
const versions = <T extends z.ZodType>(content: T) => {
	const version = z.strictObject({
		current: content,
		previous: content.optional(),
		request: z.string().max(REQUEST_MAX)
	});
	return z.strictObject({ de: version.optional(), en: version.optional() });
};
export const documentsSchema = z.strictObject({
	template: templateSchema,
	photo: z.strictObject({ letter: z.boolean(), cv: z.boolean() }),
	letter: versions(letterContent),
	cv: versions(cvContent),
	/** Missing in records saved before there was a choice, which are one page. */
	length: lengthSchema.optional(),
	/** What the page shows, kept so that a return visit continues there. */
	type: z.enum(['letter', 'cv']),
	language: languageSchema,
	/** Still true when the tab closes mid-run, which is how a return visit knows. */
	running: z.boolean()
});
export type Documents = z.infer<typeof documentsSchema>;

export const recordSchema = z
	.strictObject({
		id: z.uuid(),
		createdAt: z.iso.datetime(),
		status: z.enum(['considering', 'applied']),
		appliedAt: z.iso.date().optional(),
		url: httpUrl.optional(),
		postingText: z.string().min(1).max(POSTING_MAX),
		analysis: analysisSchema,
		/** Missing when the search failed, and in records saved before there was one. */
		research: researchSchema.optional(),
		documents: documentsSchema.optional()
	})
	.refine(({ status, appliedAt }) => (status === 'applied') === (appliedAt !== undefined));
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

/** Has no field for the profile on purpose: this is the one run that may search the web. */
export const researchRequest = z.strictObject({
	settings: settingsSchema,
	posting: z.string().trim().min(1).max(POSTING_MAX)
});

const postingAndProfile = researchRequest.extend({
	profile: z.string().trim().min(1).max(PROFILE_MAX)
});
export const analyseRequest = postingAndProfile.extend({ research: researchSchema.optional() });

export const fetchRequest = z.strictObject({ url: z.string().max(4000) });
export const checkRequest = z.strictObject({ provider: z.enum(providerIds) });

const profileText = postingAndProfile.shape.profile;
export const cvDetailsRequest = z.strictObject({ settings: settingsSchema, profile: profileText });

const revision = <T extends z.ZodType>(text: T) =>
	z.strictObject({ text, request: z.string().trim().min(1).max(REQUEST_MAX) }).optional();
const writingBase = { ...postingAndProfile.shape, language: languageSchema };
export const letterRequest = z.strictObject({
	...writingBase,
	analysis: analysisSchema.pick({ company: true, role: true, fit: true }),
	revision: revision(letterReply)
});
export type LetterRequest = z.infer<typeof letterRequest>;
export const cvRequest = z.strictObject({
	...writingBase,
	jobs: cvFactsSchema.shape.jobs,
	skills: skillGroups,
	length: lengthSchema,
	revision: revision(cvReply)
});
export type CvRequest = z.infer<typeof cvRequest>;

export const backupSchema = z.strictObject({
	app: z.enum(['apply', 'app-ply']),
	version: z.literal(1),
	exportedAt: z.iso.datetime(),
	settings: settingsSchema.optional(),
	lookUpCompany: z.boolean().optional(),
	profile: profileSchema.optional(),
	cvDetails: cvDetailsSchema.optional(),
	photo: photoSchema.optional(),
	/** What new applications start with. */
	template: templateSchema.optional(),
	length: lengthSchema.optional(),
	draft: draftSchema.optional(),
	records: z.array(recordSchema)
});
export type Backup = z.infer<typeof backupSchema>;
