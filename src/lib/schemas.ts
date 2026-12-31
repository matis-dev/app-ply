import { z } from 'zod';
import { providerIds, providers, type ProviderId } from './providers';
import { templateIds } from './templates';

export const POSTING_MAX = 60_000;
export const PROFILE_MAX = 40_000;
export const SOURCE_MAX = 100_000;
export const REQUEST_MAX = 2000;
export const PHOTO_MAX = 3_000_000;
export const PDF_MAX_BYTES = 10 * 1024 * 1024;
export const CERTIFICATES_MAX = 20;
/** All together. In a backup they grow by a third, which leaves room for other files. */
export const CERTIFICATES_MAX_BYTES = 30 * 1024 * 1024;
export const OUTCOMES_MAX = 100;
export const NOTES_MAX = 10_000;
/** A pasted part of an application form. */
export const SECTION_MAX = 10_000;
/** For one application, over all pasted parts. */
export const QUESTIONS_MAX = 30;
/** In one AI reply. Far above `QUESTIONS_MAX`, so that the page can count what did not fit. */
export const QUESTIONS_FOUND_MAX = 100;
export const DETAILS_MAX = 5000;
export const ANSWER_MAX = 8000;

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
	/** Missing in records saved before there were any. A text is empty when the posting is silent. */
	postingFacts: z
		.strictObject({
			salary: short,
			/** `YYYY-MM-DD` when the posting gives a full date, otherwise its own words. */
			closes: short,
			contact: short,
			reference: short
		})
		.optional(),
	/** Missing in records saved earlier. Empty when the posting asks for nothing special. */
	asksFor: z.array(short).max(12).optional(),
	fit: z.strictObject({
		strengths: z.array(z.strictObject({ point: long, evidence: long })).max(12),
		hurdles: z.array(z.strictObject({ point: long, detail: long })).max(12)
	}),
	language: z.strictObject({ posting: short, recommended: short, reason: long }),
	verdict: z.strictObject({ recommendation: z.enum(['apply', 'consider', 'skip']), note: long })
});
export type Analysis = z.infer<typeof analysisSchema>;
/** What the AI returns. It has to say something about each fact, so that none is overlooked. */
export const analysisReply = analysisSchema.required({ postingFacts: true, asksFor: true });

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
export const printSchema = z.array(pageSchema).min(1).max(2);

const certificateBase = z.strictObject({
	id: z.uuid(),
	name: short.min(1),
	pages: z.number().int().min(1)
});
/** What is known about each certificate, in the owner's order. The files are stored beside it. */
export const certificatesSchema = z
	.array(certificateBase.extend({ size: z.number().int().min(1) }))
	.max(CERTIFICATES_MAX);
export type Certificate = z.infer<typeof certificatesSchema>[number];

const uniqueBy =
	<K extends string>(key: K) =>
	<T extends Record<K, string>>(list: T[]) =>
		new Set(list.map((item) => item[key])).size === list.length;

const sentFileBase = z.strictObject({
	type: z.enum(['letter', 'cv']),
	/** Letters, digits, `_`, `-`, and `.pdf` only, so a restored backup cannot carry a path or HTML name. */
	name: short.regex(/^[A-Za-z0-9_-]+\.pdf$/)
});
export const sentFileSchema = sentFileBase.extend({
	bytes: z
		.instanceof(Uint8Array)
		.refine((bytes) => bytes.length > 0 && bytes.length <= PDF_MAX_BYTES)
});
export type SentFile = z.infer<typeof sentFileSchema>;
export const sentSchema = z.strictObject({
	savedAt: z.iso.datetime(),
	files: z.array(sentFileSchema).min(1).max(2).refine(uniqueBy('type'))
});
export type SentFiles = z.infer<typeof sentSchema>;

/** Same decoded ceiling as `PDF_MAX_BYTES`, so a saved file always fits in a backup. */
const pdfBase64 = z
	.base64()
	.min(1)
	.max(Math.ceil(PDF_MAX_BYTES / 3) * 4)
	.refine((data) => {
		// Not a regex: one that looks for padding at the end takes seconds on a long run of `=`.
		const padding = data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0;
		return (data.length / 4) * 3 - padding <= PDF_MAX_BYTES;
	});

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
	/** The ids of those that follow the CV. Missing until the owner chooses, which means all. */
	certificates: z.array(z.uuid()).max(CERTIFICATES_MAX).optional(),
	/** What the page shows, kept so that a return visit continues there. */
	type: z.enum(['letter', 'cv']),
	language: languageSchema,
	/** Still true when the tab closes mid-run, which is how a return visit knows. */
	running: z.boolean()
});
export type Documents = z.infer<typeof documentsSchema>;

export const outcomeTypes = ['interview', 'offer', 'rejected', 'withdrawn'] as const;
export type OutcomeType = (typeof outcomeTypes)[number];
export const outcomeSchema = z.strictObject({
	type: z.enum(outcomeTypes),
	date: z.iso.date()
});
export type Outcome = z.infer<typeof outcomeSchema>;
const uniqueOutcomes = (list: Outcome[]) =>
	new Set(list.map(({ type, date }) => `${type}:${date}`)).size === list.length;

/** How well the profile supports an answer. `yours`: a fact that only the owner can give. */
export const supports = ['good', 'partial', 'none', 'yours'] as const;
export type Support = (typeof supports)[number];
const rule = z.string().max(500);
const foundQuestion = z.strictObject({
	text: z.string().trim().min(1).max(2000),
	/** What the form asks of this answer, such as its length. Empty when it asks for nothing. */
	limit: rule,
	support: z.enum(supports),
	/** What fits best in the profile. Empty when nothing does. */
	experience: long,
	/** Short questions about what the profile leaves out. */
	asks: z.array(short).max(4),
	recommended: z.boolean()
});
/** What the AI returns when it reads a pasted part of a form. Ids are ours, as with CV details. */
export const questionsReply = z.strictObject({
	/** What the form asks of all answers together, such as "answer only one". */
	shared: rule,
	questions: z.array(foundQuestion).max(QUESTIONS_FOUND_MAX)
});
export type QuestionsReply = z.infer<typeof questionsReply>;
const answerText = z.string().max(ANSWER_MAX);
export const answerReply = z.strictObject({ answer: answerText.trim().min(1) });

const questionSchema = foundQuestion.extend({
	id: z.uuid(),
	shared: rule,
	/** The owner's own notes for this answer. They go to the AI, unlike `notes` of the application. */
	details: z.string().max(DETAILS_MAX),
	answer: z
		.strictObject({
			current: answerText,
			previous: answerText.optional(),
			request: z.string().max(REQUEST_MAX)
		})
		.optional()
});
export type Question = z.infer<typeof questionSchema>;
export const applicationQuestionsSchema = z.strictObject({
	/** What is in the field for a new part of the form, until it has been read. */
	pasted: z.string().max(SECTION_MAX),
	list: z.array(questionSchema).max(QUESTIONS_MAX).refine(uniqueBy('id')),
	/** Still true when the page closes mid-run, which is how a return visit knows. */
	running: z.boolean()
});
export type ApplicationQuestions = z.infer<typeof applicationQuestionsSchema>;

/** One analysis with what it was based on. */
const analysed = {
	analysis: analysisSchema,
	/** Missing when the search failed, and in records saved before there was one. */
	research: researchSchema.optional(),
	/** When this analysis was started. Missing until the first new one: then `createdAt`. */
	analysedAt: z.iso.datetime().optional()
};

export const recordSchema = z
	.strictObject({
		id: z.uuid(),
		createdAt: z.iso.datetime(),
		status: z.enum(['considering', 'applied']),
		appliedAt: z.iso.date().optional(),
		/** Missing: 14 days after applying. A day: chosen by the owner. Null: cleared, never asks. */
		followUpOn: z.iso.date().nullable().optional(),
		/** Missing until an outcome is recorded. Only present on an applied application. */
		outcomes: z.array(outcomeSchema).max(OUTCOMES_MAX).refine(uniqueOutcomes).optional(),
		url: httpUrl.optional(),
		postingText: z.string().min(1).max(POSTING_MAX),
		...analysed,
		previousAnalysis: z.strictObject(analysed).optional(),
		/** Still true when the page closes mid-run, which is how a return visit knows. */
		analysing: z.boolean().optional(),
		documents: documentsSchema.optional(),
		/** Missing until the owner pastes something. */
		questions: applicationQuestionsSchema.optional(),
		/** Private to the owner; never sent to any AI run. */
		notes: z.string().max(NOTES_MAX).optional()
	})
	.refine(
		({ status, appliedAt, followUpOn, outcomes }) =>
			(status === 'applied') === (appliedAt !== undefined) &&
			(status === 'applied' || (followUpOn === undefined && outcomes === undefined))
	);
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

/** Has no field for the profile on purpose: this run may search the web, like `suggestRequest`. */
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
const analysisForWriting = analysisSchema.pick({ company: true, role: true, fit: true });
export const letterRequest = z.strictObject({
	...writingBase,
	analysis: analysisForWriting,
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

/** Neither of the two has a field for the owner's private notes on the application. */
export const questionsRequest = z.strictObject({
	settings: settingsSchema,
	profile: profileText,
	analysis: analysisForWriting,
	section: z.string().trim().min(1).max(SECTION_MAX)
});
export type QuestionsRequest = z.infer<typeof questionsRequest>;
export const answerRequest = postingAndProfile.extend({
	analysis: analysisForWriting,
	question: questionSchema.pick({ text: true, limit: true, shared: true, experience: true }),
	details: questionSchema.shape.details,
	revision: revision(answerText)
});
export type AnswerRequest = z.infer<typeof answerRequest>;

/**
 * More than the boards can give for one search. Many followed companies can still go over it, and the
 * oldest jobs are then dropped. The list keeps `JOBS_MAX`, those of followed companies first.
 */
export const FOUND_MAX = 4000;
export const JOBS_MAX = 300;
/** How many jobs one AI run compares. */
export const MATCH_MAX = 25;
export const MATCH_TEXT_MAX = 5000;
export const DISMISSED_MAX = 5000;
export const TITLES_MAX = 3;

const jobTitles = z.array(z.string().trim().min(1).max(100)).min(1).max(TITLES_MAX);
const hoursWanted = z.enum(['any', 'full', 'part']);
const placeName = z.string().trim().max(100);
const radius = z.number().int().min(0).max(200);

/** What the owner is looking for, as the page keeps it. */
export const criteriaSchema = z.strictObject({
	titles: jobTitles,
	near: z.boolean(),
	place: placeName,
	radius,
	remoteGermany: z.boolean(),
	remoteEurope: z.boolean(),
	excluded: z.array(z.string().trim().min(1).max(100)).max(30),
	hours: hoursWanted,
	noAgencies: z.boolean(),
	language: z.enum(['any', ...languages])
});
export type Criteria = z.infer<typeof criteriaSchema>;

export const jobBoards = ['arbeitsagentur', 'himalayas', 'jobicy'] as const;
export type JobBoard = (typeof jobBoards)[number];
/** Hiring systems whose companies can be followed. */
export const companySystems = ['ashby', 'personio', 'greenhouse', 'recruitee'] as const;
export type CompanySystem = (typeof companySystems)[number];
export const jobSources = [...jobBoards, ...companySystems] as const;
export type JobSource = (typeof jobSources)[number];

export const COMPANIES_MAX = 20;
const companySlug = z.string().regex(/^[A-Za-z0-9](?:[A-Za-z0-9-]{0,98}[A-Za-z0-9])?$/);
export const companySchema = z.strictObject({
	system: z.enum(companySystems),
	/** Part of an address, so it holds letters, digits, and inner dashes only. */
	slug: companySlug,
	name: z.string().trim().min(1).max(100)
});
export type Company = z.infer<typeof companySchema>;
export const companyRequest = z.strictObject({
	system: z.enum(companySystems),
	slug: companySlug
});
export type CompanyRequest = z.infer<typeof companyRequest>;
/** The same for every way to write one company's link. Capitals do not count. */
export const followKey = ({ system, slug }: CompanyRequest) => `${system}:${slug.toLowerCase()}`;
export const companiesSchema = z
	.array(companySchema)
	.max(COMPANIES_MAX)
	.refine((list) => new Set(list.map(followKey)).size === list.length);
export const companyPreviewSchema = z.strictObject({
	open: z.number().int().min(0),
	titles: z.array(short.min(1)).max(5)
});
export type CompanyPreview = z.infer<typeof companyPreviewSchema>;

export const SUGGESTED_MAX = 10;
/** Has no field for the profile: this run may search the web, like `researchRequest`. */
export const suggestRequest = z.strictObject({
	settings: settingsSchema,
	field: z.string().trim().max(200),
	followed: z.array(companySchema.shape.name).max(COMPANIES_MAX)
});
const startup = z.strictObject({
	name: companySchema.shape.name,
	about: short.min(1),
	url: httpUrl
});
/** `website` is plain text here, so that one bad address does not cost the whole run. */
export const startupsReply = z.strictObject({
	startups: z.array(startup.extend({ website: z.string().max(4000) })).max(SUGGESTED_MAX)
});
export type StartupsReply = z.infer<typeof startupsReply>;
export const suggestionsSchema = z.strictObject({
	startups: z
		.array(
			startup.extend({
				website: httpUrl.optional(),
				list: companyPreviewSchema.extend(companyRequest.shape).optional()
			})
		)
		.max(SUGGESTED_MAX),
	/** False when a system did not answer, so that a list may be missing. */
	complete: z.boolean()
});
export type Suggestions = z.infer<typeof suggestionsSchema>;
export type SuggestedStartup = Suggestions['startups'][number];

const boardSearch = z.strictObject({
	titles: jobTitles,
	place: z.strictObject({ name: placeName.min(1), radius }).optional(),
	remoteGermany: z.boolean(),
	remoteEurope: z.boolean(),
	hours: hoursWanted,
	noAgencies: z.boolean()
});
const hasWhere = ({ place, remoteGermany, remoteEurope }: z.infer<typeof boardSearch>) =>
	!!place || remoteGermany || remoteEurope;

/** All that a job board can ever get. Has no field for the profile, excluded words, or companies. */
export const jobSearchSchema = boardSearch.refine(hasWhere);
export type JobSearch = z.infer<typeof jobSearchSchema>;
export const jobsRequest = boardSearch
	.extend({ companies: companiesSchema.optional() })
	.refine(hasWhere);
export type JobsRequest = z.infer<typeof jobsRequest>;

/** Part of an address and of a storage key, so it holds nothing that means something in either. */
const jobId = z.string().regex(new RegExp(`^(${jobSources.join('|')})-\\w[\\w.-]{0,200}$`));

/** A job as a board or company lists it. Without `text`, the board gives the text only for a single job. */
export const foundJobSchema = z.strictObject({
	id: jobId,
	source: z.enum(jobSources),
	url: httpUrl,
	title: short.min(1),
	company: short,
	/** Empty when a remote job names no country. */
	place: short,
	/** In kilometres from the place in the search. */
	distance: z.number().min(0).optional(),
	remote: z.enum(['full', 'partial', 'none', 'unknown']),
	hours: z.enum(['full', 'part', 'unknown']),
	published: z.iso.date(),
	text: z.string().max(POSTING_MAX).optional()
});
export type Job = z.infer<typeof foundJobSchema>;

/** `more` when a limit of ours was reached, so the board may hold more. */
const receivedSchema = z.strictObject({ count: z.number().int().min(0), more: z.boolean() });

export const foundSchema = z.strictObject({
	jobs: z.array(foundJobSchema).max(FOUND_MAX),
	/** Boards that were asked and gave no answer, or only a part of it. */
	missing: z.array(z.enum(jobBoards)),
	/** Jobs before any filter. Leaves out a board that gave no answer. Absent in lists from before. */
	received: z.partialRecord(z.enum(jobBoards), receivedSchema).optional(),
	/** Absent when no company is followed, so stored lists from before still load. */
	followed: z
		.strictObject({
			missing: z.array(short.min(1)).max(COMPANIES_MAX),
			received: z.number().int().min(0).optional(),
			/** Only in lists stored before `received`. */
			leftOut: z.number().int().min(0).optional()
		})
		.optional(),
	/** The place as the board understood it. Null when it does not know the place. */
	place: short.nullable().optional(),
	/** How far back Germany's job board was searched, in days. */
	days: z.number()
});
export type Found = z.infer<typeof foundSchema>;

export const jobTextsRequest = z.strictObject({ ids: z.array(jobId).min(1).max(MATCH_MAX) });
/** Leaves out every job whose text could not be loaded. */
export const jobTextsSchema = z.array(foundJobSchema.pick({ id: true, text: true }).required());
export type JobTexts = z.infer<typeof jobTextsSchema>;

/** The ids are made for one run, so nothing that a board wrote names a block of the prompt. */
const matchJob = foundJobSchema
	.pick({ title: true, company: true, place: true, remote: true, hours: true })
	.extend({ id: z.string().regex(/^job-\d{1,2}$/), text: z.string().min(1).max(MATCH_TEXT_MAX) });
export type MatchJob = z.infer<typeof matchJob>;
export const matchRequest = z.strictObject({
	settings: settingsSchema,
	profile: z.string().trim().min(1).max(PROFILE_MAX),
	jobs: z.array(matchJob).min(1).max(MATCH_MAX)
});

export const fits = ['good', 'possible', 'poor'] as const;
export type Fit = (typeof fits)[number];
const rating = z.strictObject({ fit: z.enum(fits), reason: long });
export const matchReply = z.strictObject({
	ratings: z.array(rating.extend({ id: short })).max(2 * MATCH_MAX)
});
export type Ratings = z.infer<typeof matchReply>['ratings'];

const listedJob = foundJobSchema.extend({ isNew: z.boolean(), rating: rating.optional() });
export type ListedJob = z.infer<typeof listedJob>;
/** The last search, as it is shown again on return. */
export const jobListSchema = z.strictObject({
	...foundSchema.shape,
	jobs: z.array(listedJob).max(JOBS_MAX),
	searchedAt: z.iso.datetime(),
	/** What the search sent. The form may have changed since. Absent in lists from before. */
	sent: jobsRequest.optional(),
	/** The language that was wanted. Many texts, and so their language, are only known later. */
	language: criteriaSchema.shape.language,
	/** When the profile was saved that the ratings are based on. */
	comparedWith: z.iso.datetime().optional()
});
export type JobList = z.infer<typeof jobListSchema>;
export const dismissedSchema = z.array(jobId).max(DISMISSED_MAX);

export const backupSchema = z.strictObject({
	app: z.enum(['apply', 'app-ply']),
	version: z.literal(1),
	exportedAt: z.iso.datetime(),
	settings: settingsSchema.optional(),
	lookUpCompany: z.boolean().optional(),
	jobCriteria: criteriaSchema.optional(),
	compareJobs: z.boolean().optional(),
	dismissedJobs: dismissedSchema.optional(),
	companies: companiesSchema.optional(),
	profile: profileSchema.optional(),
	cvDetails: cvDetailsSchema.optional(),
	photo: photoSchema.optional(),
	certificates: z
		.array(certificateBase.extend({ data: pdfBase64 }))
		.max(CERTIFICATES_MAX)
		.refine(uniqueBy('id'))
		.optional(),
	sent: z
		.array(
			z.strictObject({
				id: z.uuid(),
				savedAt: z.iso.datetime(),
				files: z
					.array(sentFileBase.extend({ data: pdfBase64 }))
					.min(1)
					.max(2)
					.refine(uniqueBy('type'))
			})
		)
		.refine(uniqueBy('id'))
		.optional(),
	/** What new applications start with. */
	template: templateSchema.optional(),
	length: lengthSchema.optional(),
	draft: draftSchema.optional(),
	records: z.array(recordSchema)
});
export type Backup = z.infer<typeof backupSchema>;
