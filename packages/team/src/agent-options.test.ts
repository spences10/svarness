import {
	Conversation,
	type ChatModel,
	type ConversationOptions,
} from '@svarness/core';
import { memory_writer } from '@svarness/core/test';
import { expect, test } from 'vite-plus/test';
import { agent_options } from './agent-options.ts';

const path = 'src/a.ts';

const model: ChatModel = {
	async reply({ messages, on_change }) {
		await on_change!({ path, contents: messages.at(-1)!.text });
	},
};

// Like the LSP session, the reporter resolves paths in its own checkout.
function checkout() {
	const files: Record<string, string> = {};
	const reports: string[] = [];

	return {
		writer: memory_writer(files),
		reports,
		checker: async () => ({
			command: 'check',
			exitCode: 0,
			output: files[path] ?? '',
		}),
		async report(changed: readonly string[]) {
			const text = changed.map((file) => files[file]).join(', ');

			reports.push(text);

			return `Diagnostics: ${text}`;
		},
	};
}

async function edit(options: ConversationOptions, contents: string) {
	const chat = new Conversation(options);

	await chat.send(contents);
	const reply = chat.messages.at(-1)!;

	chat.dispose();
	expect(reply.check?.output).toBe(contents);

	return reply.text;
}

test('the coordinator and a shared agent report the same checkout', async () => {
	const parent = { model, check: () => ['check'], ...checkout() };
	const shared = agent_options(parent, { name: 'shared' });

	expect(await edit(parent, 'first')).toContain('Diagnostics: first');
	expect(await edit(shared, 'second')).toContain(
		'Diagnostics: second',
	);
	expect(parent.reports).toEqual(['first', 'second']);
});

test('turn-end checks require write access and both sides to provide them', () => {
	const parent = { model, ...checkout() };
	const own = checkout();
	const spec = { name: 'agent' };

	for (const options of [
		agent_options(parent, { ...spec, tools: [] }, undefined, own),
		agent_options(
			{ model, writer: parent.writer },
			spec,
			undefined,
			own,
		),
		agent_options(parent, spec, undefined, { writer: own.writer }),
	]) {
		expect(options.checker).toBeUndefined();
		expect(options.report).toBeUndefined();
	}
});

for (const name of ['worktree', 'sandbox']) {
	test(`a ${name} never reports the coordinator's copy of the changed path`, async () => {
		const parent = { model, check: () => ['check'], ...checkout() };
		const own = { ...checkout(), sandbox: name === 'sandbox' };
		const isolated = agent_options(parent, { name }, undefined, own);

		const silent = agent_options(parent, { name }, undefined, {
			...own,
			report: undefined,
		});

		await edit(parent, 'coordinator');
		expect(await edit(isolated, name)).toContain(
			`Diagnostics: ${name}`,
		);
		expect(await edit(silent, 'later')).not.toContain('Diagnostics:');
		expect(own.reports).toEqual([name]);
		expect(parent.reports).toEqual(['coordinator']);
	});
}
