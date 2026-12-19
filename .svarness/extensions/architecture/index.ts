import type { HarnessApi } from 'svarness';
import create_project from './policy.ts';

type ArchitectureApi = Pick<
	HarnessApi,
	'cwd' | 'trusted' | 'register_tool'
> & {
	helpers: Pick<HarnessApi['helpers'], 'text'>;
};

export default function architecture(api: ArchitectureApi) {
	if (!api.trusted()) return;
	const project = create_project(api.cwd);

	api.register_tool({
		name: 'review_architecture',
		description:
			'Look up possible owners, sibling files and oversized functions or files for a project source path and topic words (e.g. "queue steering").',
		parameters: {
			type: 'object',
			properties: {
				path: { type: 'string' },
				topic: { type: 'string' },
			},
			required: ['path', 'topic'],
			additionalProperties: false,
		},
		async run(input) {
			if (!api.trusted())
				return { text: 'Project trust required.', is_error: true };
			const topic = api.helpers.text(input.topic).trim();

			const text =
				topic && project.lookup(api.helpers.text(input.path), topic);

			if (!text)
				return {
					text: 'Give a project source path and topic.',
					is_error: true,
				};

			return { text };
		},
	});
}
