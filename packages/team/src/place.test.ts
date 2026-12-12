import { expect, test } from 'vite-plus/test';
import { coordinator_tools, Team } from './index.ts';
import { held } from './test/fixtures.ts';

async function checkout() {
	return {
		branch: 'agents/a',
		ports: {},
		async close() {
			return {
				branch: 'agents/a',
				kept: true,
				commits: 0,
				diffstat: '',
			};
		},
	};
}

test.each([
	[undefined, 'on this machine, in this checkout.'],
	['worktree', 'in a worktree, on branch agents/a.'],
	[
		'daytona',
		'in a daytona sandbox, for untrusted code or a network policy. Your keys never enter it. Changes come back on branch agents/a when it is stopped.',
	],
] as const)(
	'agent_spawn says where the agent works for workspace %s',
	async (workspace, place) => {
		const team = new Team({
			parent: { model: held().model },
			open_workspace: checkout,
			sandboxes: {
				providers: () => ['daytona'],
				text: () => 'Sandbox providers an agent can run in: daytona.',
				open: checkout,
			},
		});

		try {
			const spawn = coordinator_tools(team).find(
				(tool) => tool.name === 'agent_spawn',
			)!;

			const result = await spawn.run(
				{ name: 'a', task: 't', ...(workspace && { workspace }) },
				new AbortController().signal,
			);

			expect(result.text).toContain(`Agent a is running ${place}`);
		} finally {
			team.dispose();
		}
	},
);
