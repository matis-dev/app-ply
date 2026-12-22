import type { CvContent, CvFacts, CvReply, Language } from '../schemas';

/**
 * Puts the AI's wording into the owner's CV. Employers, titles, dates, and the list of jobs come
 * from the facts alone, and a skill the facts do not hold is dropped.
 */
export function buildCv(facts: CvFacts, reply: CvReply, language: Language): CvContent {
	const bullets = new Map(reply.jobs.map((job) => [job.id, job.bullets]));
	const position = new Map(reply.skills.map((skill, index) => [skill.toLowerCase(), index]));
	const rank = (skill: string) => position.get(skill.toLowerCase()) ?? -1;
	const skills = facts.skills
		.map(({ name, items }) => ({
			name,
			items: items.filter((item) => rank(item) >= 0).sort((a, b) => rank(a) - rank(b))
		}))
		.filter(({ items }) => items.length > 0);
	return {
		...facts,
		summary: reply.summary,
		jobs: facts.jobs.map((job) => ({ ...job, bullets: bullets.get(job.id) ?? job.bullets })),
		skills: skills.length > 0 ? skills : facts.skills,
		languages: facts.languages[language]
	};
}
