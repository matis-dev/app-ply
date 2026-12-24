import type { Language } from '../schemas';

/** Words printed on the documents. They follow the document's language, not the interface's. */
export const labels = {
	de: {
		about: 'Über mich',
		experience: 'Berufserfahrung',
		education: 'Ausbildung',
		skills: 'Kenntnisse',
		languages: 'Sprachen',
		contact: 'Kontakt',
		since: 'seit',
		letter: 'Anschreiben',
		cv: 'Lebenslauf',
		application: 'Bewerbung'
	},
	en: {
		about: 'About me',
		experience: 'Experience',
		education: 'Education',
		skills: 'Skills',
		languages: 'Languages',
		contact: 'Contact',
		since: 'since',
		letter: 'Cover letter',
		cv: 'CV',
		application: 'Application'
	}
} as const satisfies Record<Language, Record<string, string>>;

export const formatPeriod = (
	{ start, end }: { start: string; end?: string },
	language: Language
) => (end ? `${start} - ${end}` : `${labels[language].since} ${start}`);

/** The analysis names the language in free text; the first one it mentions wins. */
export const suggestLanguage = (recommended: string): Language =>
	/^(german|deutsch)/i.test(/german|deutsch|english|englisch/i.exec(recommended)?.[0] ?? '')
		? 'de'
		: 'en';
