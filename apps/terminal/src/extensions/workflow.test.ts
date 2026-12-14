import type { JsonObject } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import {
	extension_tools,
	extensions,
	offline_extensions,
	start_extensions,
} from './index.ts';

test('workflow_advice is live only and cannot change workspaces or run cases', async () => {
	const names: (string | undefined)[] = [];

	const live = start_extensions(
		{
			auth_path: '',
			cwd: '/project',
			advice: {
				async eval_advice(name) {
					names.push(name);

					return `Project evals · ${name ?? 'latest'}`;
				},
				model_history: () => 'Workspace history: two models',
			},
		},
		extensions.filter((extension) => extension.id === 'workflow'),
	);

	const [tool] = extension_tools(live);
	const signal = new AbortController().signal;
	expect(tool.name).toBe('workflow_advice');
	expect(
		extension_tools(offline_extensions()).map((t) => t.name),
	).not.toContain(tool.name);
	expect(await tool.run({}, signal)).toEqual({
		text: 'Project evals · latest\n\nWorkspace history: two models',
	});
	expect(await tool.run({ case_name: 'fix-login' }, signal)).toEqual({
		text: 'Project evals · fix-login\n\nWorkspace history: two models',
	});

	const invalid: JsonObject[] = [
		{ workspace: '/elsewhere' },
		{ run: true },
		{ case_name: '../elsewhere' },
		{ case_name: 3 },
	];

	for (const args of invalid)
		expect((await tool.run(args, signal)).is_error).toBe(true);

	for (const case_name of ['', null])
		expect((await tool.run({ case_name }, signal)).text).toContain(
			'Project evals · latest',
		);
	expect(names).toEqual([
		undefined,
		'fix-login',
		undefined,
		undefined,
	]);
});
