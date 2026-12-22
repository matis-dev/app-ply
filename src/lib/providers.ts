/** What each AI command-line tool offers. Verified facts: docs/spikes/cli-bridge.md. */
export const providers = {
	claude: {
		name: 'Claude Code',
		models: ['haiku', 'sonnet', 'opus'],
		defaultModel: 'sonnet',
		efforts: ['low', 'medium', 'high', 'xhigh', 'max'],
		defaultEffort: 'medium'
	}
} as const;

export type ProviderId = keyof typeof providers;
