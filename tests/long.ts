import type { CvContent, LetterContent } from '../src/lib/schemas.ts';
import { facts } from './samples.ts';

/** Made-up text about as long as the real documents, to check that a full page still fits. */
const person = { name: facts.name, title: facts.title, contact: facts.contact };

export const fullLetter: LetterContent = {
	...person,
	greeting: 'Sehr geehrtes Nordlicht-Team,',
	body: `hiermit bewerbe ich mich auf die Position als Senior Frontend Engineer (m/w/d) in Berlin.

Mit meiner langjährigen Erfahrung in der Frontend-Architektur, in UI/UX-Systemen und in der Produktentwicklung bei Hafen Digital und Kiosk Labs liegt mein Fokus darauf, für jede Aufgabe das passende Werkzeug zu wählen, um pragmatische und verlässliche Ergebnisse zu erzielen. Ich bin darauf spezialisiert, anspruchsvolle Abläufe in verständliche, responsive und barrierefreie (WCAG) Webanwendungen zu übersetzen, mit skalierbaren Komponentenbibliotheken und sauberer Architektur.

Durch meine Arbeit an der Buchungsplattform von Hafen Digital bringe ich fundierte Praxis in TypeScript, React, Testing und sicherheitsbewusster Frontend-Entwicklung mit. Zudem nutze ich agentische KI-Werkzeuge routiniert im Arbeitsalltag, um Entwicklungsprozesse effizient zu gestalten, ohne Abstriche bei Codequalität und Barrierefreiheit zu machen.

Als in Berlin ansässiger Entwickler mit fließenden Deutsch- und Englischkenntnissen begeistert mich Ihr Ziel, den Alltag in Kliniken mit guter Software zu erleichtern.

Vielen Dank für Ihre Zeit und die Prüfung meiner Unterlagen.`,
	closing: 'Mit freundlichen Grüßen'
};

const duties = [
	'Web applications development and maintenance (JavaScript, TypeScript, React, Sass),',
	'Writing unit tests in Jest and React Testing Library,',
	'Setup of new utilities for applications,',
	'UI/UX design consultation,',
	'Accessibility consultation (WCAG),',
	'Third-party library integration (e.g. Video.js, Photo Sphere Viewer, Swiper.js)'
];
const job = (id: string, start: string, end: string | undefined, count: number) => ({
	id,
	start,
	...(end && { end }),
	title: 'Senior Web Engineer',
	employer: 'Hafen Digital GmbH',
	place: 'Berlin, Germany',
	bullets: duties.slice(0, count)
});

export const fullCv: CvContent = {
	...person,
	summary:
		'I am a software developer with a passion for designing and building useful, accessible products.\nI thrive on turning ideas into functional, user-friendly software that makes a difference. For me, coding is not just a profession but a creative outlet that drives my curiosity.',
	jobs: [
		job('a', '2026', undefined, 6),
		job('b', '2022', '2026', 6),
		job('c', '2019', '2021', 6),
		job('d', '2018', '2019', 3),
		job('e', '2011', undefined, 2)
	],
	education: [
		{
			start: '2008',
			end: '2011',
			title: 'Oceanography',
			place: 'Gdańsk University, Gdańsk, Poland'
		},
		{ start: '2015', end: '2019', title: 'Computer Science', place: 'Poznań, Poland' }
	],
	skills: [
		{
			name: 'Dev skills',
			items:
				'JavaScript, TypeScript, React, Angular, jQuery, HTML, CSS, Sass, Bootstrap, Web Components, WordPress, Drupal, Node.js, Express, Storybook, Jest, Jasmine, Git, Azure, GitLab, AWS, SQL, NoSQL, Agile, Jira'.split(
					', '
				)
		},
		{
			name: 'UI/UX skills',
			items: ['Accessibility (WCAG)', 'SEO', 'Style guides', 'Graphic design', 'Figma', 'Penpot']
		}
	],
	languages: 'Polish, English, German'
};
