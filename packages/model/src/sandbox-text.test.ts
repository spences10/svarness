import { expect, test } from 'vite-plus/test';
import { command_tool } from './command-tool.ts';
import { change_tools } from './workspace-tools.ts';

const rules = { outside_writes: true } as const;

const described = (
	given?: Parameters<typeof command_tool>[0],
): string[] => [
	command_tool(given).description,
	...change_tools(given).map((tool) => tool.description),
];

test('in a sandbox at a provider, every tool says its commands and writes are not on the user machine', () => {
	for (const text of described({ ...rules, sandbox: true })) {
		expect(text).toContain(
			"this agent's sandbox at a provider, not on the user's machine",
		);
		expect(text).toContain('the sandbox is the boundary');
	}
});

test('in the fake sandbox, every tool says it runs on the user machine, not isolated', () => {
	for (const text of described({
		...rules,
		sandbox: true,
		on_host: true,
	})) {
		expect(text).toContain(
			"this agent's fake sandbox, a separate copy of the repository on the user's machine, not isolated from it",
		);
		expect(text).not.toContain('at a provider');
		expect(text).not.toContain('the sandbox is the boundary');
		expect(text).toContain(
			"nothing isolates it from the user's machine, so a command here can touch what the user's own commands can",
		);
		expect(text).toContain('without review, whatever the edit mode');
		expect(text).toContain('branch agents/<your name>');
	}
});

test('in a plain local workspace, no tool mentions a sandbox', () => {
	for (const text of described(rules)) {
		expect(text).not.toContain('sandbox');
		expect(text).not.toContain('provider');
	}
});
