import type {
	ExtensionAgentHost,
	ExtensionSetting,
	HarnessApi,
} from 'svarness';

export type AgentPreferences = Pick<
	ExtensionAgentHost,
	'limit' | 'branch_prompt'
>;

export type PreferenceApi = Pick<
	HarnessApi,
	'settings_groups' | 'register_settings_group'
> & {
	register_setting(setting: ExtensionSetting): () => string;
};

export function register_preferences(
	api: PreferenceApi,
): AgentPreferences | undefined {
	if (!api.settings_groups) return;

	const group = 'agents';
	api.register_settings_group({
		key: group,
		label: 'Agents',
		hint: 'Concurrent agents and finished branches.',
		empty: 'No agent settings.',
		subscribe: () => () => {},
	});

	const limit = api.register_setting({
		group,
		key: 'agent_limit',
		label: 'Agents at once',
		hint: 'How many agents run at the same time; the rest wait in a queue. Each running agent makes its own model requests.',
		options: ['1', '2', '4', '8'].map((value) => ({
			value,
			label: value === '1' ? '1 agent' : value + ' agents',
		})),
		default: '4',
	});
	const branch = api.register_setting({
		group,
		key: 'branch_prompt',
		label: 'Finished branch',
		hint: "When an agent finishes with a branch: open a pull request for it, or ask once whether to merge it when none can be opened. Keep the branch does neither; git branch --list 'agents/*' lists kept branches.",
		options: [
			{ value: 'on', label: 'Pull request, else ask' },
			{ value: 'off', label: 'Keep the branch' },
		],
		default: 'on',
	});

	return {
		limit: () => Number(limit()),
		branch_prompt: () => branch() === 'on',
	};
}
