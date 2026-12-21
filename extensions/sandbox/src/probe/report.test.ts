import { expect, test } from 'vite-plus/test';
import { image_report } from './report.ts';

test('each listed image says passed with its contents, why it is not used, or not probed', () => {
	const ok = {
		at: 1,
		key_id: '',
		contents: 'Debian. Tools: git, tar.',
		missing: [],
		error: null,
		note: null,
	};

	expect(
		image_report(
			{ 'docker-cloud': ['node:22', 'node:22-alpine', 'new'] },
			{
				'docker-cloud': {
					'node:22': ok,
					'node:22-alpine': { ...ok, missing: ['git'] },
				},
			},
		),
	).toEqual([
		'docker-cloud › node:22 │ passed: Debian. Tools: git, tar.',
		'docker-cloud › node:22-alpine │ not used: no git, which the hand-in runs',
		'docker-cloud › new │ not probed yet: usable until a probe says otherwise',
	]);
});
