import type { Analysis, ApplicationRecord, Settings } from '../src/lib/schemas.ts';

export const settings: Settings = { provider: 'claude', model: 'sonnet', effort: 'medium' };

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

export const record: ApplicationRecord = {
	id: '0b0e8f0a-52a7-4c0e-9a55-1f3f1f0f0001',
	createdAt: '2026-12-01T10:00:00.000Z',
	status: 'considering',
	url: 'https://jobs.example/frontend',
	postingText: 'Senior Frontend Engineer (m/w/d) in Berlin.',
	analysis
};
