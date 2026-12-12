import { expect, test } from 'vite-plus/test';
import { memory_writer } from '@svarness/core/test';
import {
	coordinator_tools,
	type SandboxPlaces,
	Team,
} from './index.ts';
import { held } from './test/held.ts';

// An agent's own checkout, opened by whoever the team asks.
const out_there = (branch = 'agents/a') => ({
	branch,
	ports: { writer: memory_writer(), sandbox: true },
	async close() {
		return { branch, kept: true, commits: 0, diffstat: '' };
	},
});

function spawn_of(team: Team) {
	return coordinator_tools(team).find(
		(tool) => tool.name === 'agent_spawn',
	)!;
}

const signal = new AbortController().signal;

test('a spawn says the agent works on this machine', async () => {
	const team = new Team({
		parent: { model: held().model },
	});

	const result = await spawn_of(team).run(
		{ name: 'a', task: 't' },
		signal,
	);

	expect(result.text).toContain(
		'Agent a is running on this machine, in this checkout.',
	);
	team.stop_all();
	team.dispose();
});

test('a spawn says the agent works in a worktree, on its branch', async () => {
	const team = new Team({
		parent: { model: held().model },
		open_workspace: async () => out_there(),
	});

	const result = await spawn_of(team).run(
		{ name: 'a', task: 't', workspace: 'worktree' },
		signal,
	);

	expect(result.text).toContain('in a worktree, on branch agents/a.');
	team.stop_all();
	team.dispose();
});

test('a spawn says the agent works in a sandbox, why, and where its changes go', async () => {
	const places: SandboxPlaces = {
		providers: () => ['daytona'],
		text: () => 'Sandbox providers an agent can run in: daytona.',
		open: async () => out_there(),
	};

	const team = new Team({
		parent: { model: held().model },
		sandboxes: places,
	});

	const result = await spawn_of(team).run(
		{ name: 'a', task: 't', workspace: 'daytona' },
		signal,
	);

	// The place, the reason to pick it, and where its work comes back.
	expect(result.text).toContain(
		'in a daytona sandbox, for untrusted code or a network policy. Your keys never enter it. Changes come back on branch agents/a when it is stopped.',
	);
	team.stop_all();
	team.dispose();
});
