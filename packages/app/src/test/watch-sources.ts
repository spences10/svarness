import type { WidgetSourceInfo } from '@svarness/domain';

export const watch_sources: readonly WidgetSourceInfo[] = [
	{
		name: 'file',
		description: '',
		args: {
			path: { type: 'string', required: true, description: '' },
		},
	},
	{
		name: 'usage',
		description: '',
		args: { scope: { type: 'string', description: '' } },
	},
	{ name: 'git_status', description: '', args: {} },
];
