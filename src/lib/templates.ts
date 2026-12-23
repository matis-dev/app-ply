export const templateIds = ['styled', 'editorial', 'swiss', 'brief', 'plain'] as const;
export type TemplateId = (typeof templateIds)[number];
export type FontId = 'roboto' | 'serif' | 'sans';

type Template = {
	/** The bundled font families the template embeds in its PDF. */
	fonts: readonly FontId[];
	/** About how many characters a full line of a letter holds, measured on the page. */
	letterLine: number;
};
export const templates = {
	styled: { fonts: ['roboto'], letterLine: 55 },
	editorial: { fonts: ['serif', 'sans'], letterLine: 75 },
	swiss: { fonts: ['sans'], letterLine: 70 },
	brief: { fonts: ['serif', 'sans'], letterLine: 95 },
	plain: { fonts: ['roboto'], letterLine: 105 }
} as const satisfies Record<TemplateId, Template>;
