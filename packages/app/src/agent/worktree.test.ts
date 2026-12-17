import { memory_writer } from '@svarness/core/testing';
import { expect, test } from 'vite-plus/test';
import { agent_options } from './ports.ts';

const model = { async reply() {} };

test("a sandbox replaces every port and leaves none of the parent's", () => {
	const own = memory_writer();

	const tools = {
		read: async () => '',
		list: async () => '',
		codemode: async () => '',
	};

	const asked: unknown[] = [];

	const parent = {
		model,
		writer: memory_writer().writer,
		shell: {
			cwd: '/parent',
			async run() {
				throw new Error('Unexpected parent command');
			},
		},
	};

	const options = agent_options(
		parent,
		{ name: 'a' },
		(agent) => {
			asked.push(agent.tools);

			return parent.model;
		},
		{ writer: own.writer, tools, sandbox: true },
	);

	expect(options.writer).toBe(own.writer);
	expect(options.shell).toBeUndefined();
	expect(asked).toEqual([tools]);
	expect(options.extra_tools?.()).toEqual([]);
});

test('agents inherit shareable tools only in the parent checkout', () => {
	const tool = {
		name: 'x',
		description: '',
		parameters: {},
		run: async () => ({ text: '' }),
	};

	const parent = {
		model,
		extra_tools: () => [
			tool,
			{ ...tool, name: 'local', inherit: false },
		],
	};

	expect(agent_options(parent, { name: 'a' }).extra_tools!()).toEqual(
		[tool],
	);
	expect(
		agent_options(parent, { name: 'a' }, undefined, {
			writer: memory_writer().writer,
		}).extra_tools!(),
	).toEqual([]);
});
