/** What each AI command-line tool offers. Verified facts: docs/spikes/cli-bridge.md. */
export const providers = {
	claude: {
		name: 'Claude Code',
		models: ['haiku', 'sonnet', 'opus'],
		defaultModel: 'sonnet',
		efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
		defaultEffort: 'medium'
	},
	gemini: {
		name: 'Gemini (Antigravity)',
		models: ['gemini-helium', 'gemini-4-neon'],
		defaultModel: 'gemini-4-neon',
		efforts: ['low', 'medium', 'high', 'xhigh'],
		defaultEffort: 'medium'
	}
} as const;

export type ProviderId = keyof typeof providers;
export const providerIds = Object.keys(providers) as ProviderId[];
