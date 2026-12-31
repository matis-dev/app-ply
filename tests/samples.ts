import type {
	Analysis,
	ApplicationRecord,
	Company,
	Criteria,
	CvFacts,
	CvReply,
	Found,
	Job,
	LetterText,
	Question,
	QuestionsReply,
	Research,
	Suggestions
} from '../src/lib/schemas.ts';

export const settings = { provider: 'claude', model: 'sonnet', effort: 'medium' } as const;
export const gemini = { provider: 'gemini', model: 'gemini-4-neon', effort: 'medium' } as const;

export const analysis: Analysis = {
	company: {
		name: 'Nordlicht Software GmbH',
		summary: 'Nordlicht builds scheduling software for hospitals and clinics.'
	},
	role: {
		title: 'Senior Frontend Engineer (m/w/d)',
		location: 'Berlin',
		schedule: 'Hybrid, three days a week on site',
		focus: ['Own the web client used by ward staff.', 'Lead the move to a shared design system.'],
		stack: ['TypeScript', 'React', 'Node.js']
	},
	postingFacts: {
		salary: '65.000 bis 75.000 € im Jahr',
		closes: '2027-01-15',
		contact: 'Jana Beispiel, jobs@company.example',
		reference: 'NL-2026-114'
	},
	asksFor: ['Salary expectation', 'Earliest start date'],
	fit: {
		strengths: [
			{
				point: 'You have run React in production for years.',
				evidence: 'Web engineer, 2022 to 2026'
			}
		],
		hurdles: [
			{ point: 'Three days on site.', detail: 'You live about an hour from Berlin by train.' }
		]
	},
	language: {
		posting: 'German',
		recommended: 'German',
		reason: 'The posting is in German and asks for German documents.'
	},
	verdict: {
		recommendation: 'apply',
		note: 'The core stack matches; the commute is the open point.'
	}
};

export const research: Research = {
	findings: [
		{
			text: 'Nordlicht was founded in 2011 and has about 140 employees.',
			url: 'https://www.company.example/about'
		},
		{
			text: 'In October 2026 it announced that it will close its Leipzig office.',
			url: 'https://news.example/nordlicht-leipzig'
		}
	]
};

/** Saved before an analysis held the facts of the posting. */
export const record: ApplicationRecord = {
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0001',
	createdAt: '2026-12-01T10:00:00.000Z',
	status: 'considering',
	url: 'https://jobs.example/frontend',
	postingText: 'Senior Frontend Engineer (m/w/d) in Berlin.',
	analysis: { ...analysis, postingFacts: undefined, asksFor: undefined },
	research
};

export const criteria: Criteria = {
	titles: ['Frontend Developer'],
	near: true,
	place: '10115 Berlin',
	radius: 25,
	remoteGermany: true,
	remoteEurope: false,
	excluded: [],
	hours: 'any',
	noAgencies: false,
	language: 'any'
};

const german =
	'Wir suchen dich für unser Team. Du entwickelst mit uns die Oberfläche und bist für die Qualität verantwortlich. Das bringst du mit: Erfahrung mit React und TypeScript.';
export const jobs: Job[] = [
	{
		id: 'arbeitsagentur-1001-A-S',
		source: 'arbeitsagentur',
		url: 'https://www.arbeitsagentur.de/jobsuche/jobdetail/1001-A-S',
		title: 'Frontend Developer (m/w/d)',
		company: 'Nordlicht Software GmbH',
		place: 'Berlin',
		distance: 4,
		remote: 'partial',
		hours: 'full',
		published: '2026-12-20'
	},
	{
		id: 'himalayas-web-engineer-22',
		source: 'himalayas',
		url: 'https://himalayas.app/companies/kiosk/jobs/web-engineer-22',
		title: 'Web Engineer',
		company: 'Kiosk Labs',
		place: 'Germany',
		remote: 'full',
		hours: 'full',
		published: '2026-12-18',
		text: german
	},
	{
		id: 'jobicy-33',
		source: 'jobicy',
		url: 'https://jobicy.com/jobs/33-sap-consultant',
		title: 'SAP Consultant',
		company: 'Hafen Digital GmbH',
		place: '',
		remote: 'full',
		hours: 'unknown',
		published: '2026-12-15',
		text: 'You will advise our clients and work with the team. We offer training for you, and you are free to work from the place of your choice. This is the role for you.'
	}
];

export const company: Company = { system: 'ashby', slug: 'n8n', name: 'n8n' };
export const companyJob: Job = {
	id: 'ashby-1',
	source: 'ashby',
	url: 'https://jobs.ashbyhq.com/n8n/1',
	title: 'Software Engineer',
	company: 'n8n',
	place: 'Berlin, Germany',
	remote: 'partial',
	hours: 'full',
	published: '2026-09-15',
	text: 'Build workflow automation with TypeScript and Node.js. You will work with the product team to ship reliable features.'
};
export const greenhouseJob: Job = {
	id: 'greenhouse-n26-4201',
	source: 'greenhouse',
	url: 'https://n26.com/en-eu/careers/positions/4201',
	title: 'Senior Frontend Engineer',
	company: 'N26',
	place: 'Berlin, Germany',
	remote: 'partial',
	hours: 'unknown',
	published: '2026-12-18',
	text: 'Build banking features in TypeScript and React.'
};

/** What every job board sent, none of them up to its limit. */
export const received: Found['received'] = {
	arbeitsagentur: { count: 9, more: false },
	himalayas: { count: 6, more: false },
	jobicy: { count: 4, more: false }
};

export const suggestions: Suggestions = {
	startups: [
		{
			name: 'Peec AI',
			about: 'Tracks how brands appear in AI search answers.',
			url: 'https://ranking.example/startups-2026',
			website: 'https://peec.ai',
			list: {
				system: 'ashby',
				slug: 'peec',
				open: 12,
				titles: ['Frontend Engineer', 'Backend Engineer', 'Product Designer']
			}
		},
		{
			name: 'Nordlicht Energy GmbH',
			about: 'Builds grid storage controls for wind farms.',
			url: 'https://ranking.example/climate-berlin',
			website: 'https://nordlicht-energy.example',
			list: {
				system: 'greenhouse',
				slug: 'nordlicht-energy',
				open: 4,
				titles: ['Software Engineer', 'Data Engineer']
			}
		},
		{
			name: 'VARM',
			about: 'Trains and equips installers for building insulation.',
			url: 'https://ranking.example/climate-berlin',
			website: 'https://varm.earth'
		}
	],
	complete: true
};

export const facts: CvFacts = {
	name: 'Alex Müller',
	title: 'Senior Web Engineer',
	contact: {
		email: 'alex@example.com',
		phone: '+49 30 0000000',
		street: 'Beispielweg 1',
		city: '10115 Berlin',
		linkedin: 'alex-mueller',
		website: 'alex.example'
	},
	summary: 'I build accessible web applications.',
	jobs: [
		{
			id: 'job-a',
			start: '2022',
			title: 'Senior Web Engineer',
			employer: 'Hafen Digital GmbH',
			place: 'Berlin, Germany',
			bullets: ['Built the booking app in React.', 'Led the accessibility reviews.']
		},
		{
			id: 'job-b',
			start: '2018',
			end: '2022',
			title: 'Web Developer',
			employer: 'Kiosk Labs',
			place: 'Gdańsk, Poland',
			bullets: ['Maintained PHP sites.']
		}
	],
	education: [{ start: '2014', end: '2018', title: 'Computer Science', place: 'Gdańsk' }],
	skills: [
		{ name: 'Dev skills', items: ['TypeScript', 'React', 'PHP'] },
		{ name: 'UI/UX skills', items: ['Figma', 'WCAG'] }
	],
	languages: { de: 'Polnisch, Englisch, Deutsch', en: 'Polish, English, German' }
};

export const letterText: LetterText = {
	greeting: 'Sehr geehrtes Nordlicht-Team,',
	body: 'hiermit bewerbe ich mich auf die Position als Senior Frontend Engineer (m/w/d) in Berlin.\n\nBei Hafen Digital habe ich die Buchungsanwendung in React gebaut und die Prüfungen zur Barrierefreiheit geleitet.\n\nVielen Dank für Ihre Zeit.',
	closing: 'Mit freundlichen Grüßen'
};

export const cvAnswer: CvReply = {
	summary: 'Ich baue barrierefreie Webanwendungen für Kliniken.',
	jobs: [{ id: 'job-a', bullets: ['Buchungsanwendung in React gebaut.'] }],
	skills: ['React', 'TypeScript', 'WCAG']
};

/** One transparent pixel. */
export const photo =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** A plain grey square, visible in screenshots. */
export const greyPhoto =
	'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAAAAABX3VL4AAAADklEQVR4nGPYt49h3z4ACO4C+Qh6NHcAAAAASUVORK5CYII=';

/** Three questions of one form, of which only one is to be answered, and one about a fact. */
export const questionsFound: QuestionsReply = {
	shared: 'Answer only one of the questions.',
	questions: [
		{
			text: 'Describe a time you changed a product request for a better user experience.',
			limit: 'Four paragraphs or less.',
			support: 'partial',
			experience: 'You led the accessibility reviews at Hafen Digital.',
			asks: ['What was the request, and who made it?', 'What was shipped in the end?'],
			recommended: true
		},
		{
			text: 'What have you gone deep on because you could not let it go?',
			limit: 'Four paragraphs or less.',
			support: 'none',
			experience: '',
			asks: ['Which problem kept coming back to you at work?'],
			recommended: false
		},
		{
			text: 'What is your salary expectation?',
			limit: '',
			support: 'yours',
			experience: '',
			asks: [],
			recommended: false
		}
	]
};
export const questions: Question[] = questionsFound.questions.map((question, index) => ({
	...question,
	id: `0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f010${index}`,
	shared: questionsFound.shared,
	details: ''
}));
