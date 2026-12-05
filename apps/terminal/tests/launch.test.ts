import { createConversation, createHarness } from '@sth/core';
import { local_workspace } from '@sth/local';
import { expect, mock, test } from 'bun:test';
import { parse_launch, parse_target } from '../src/args';
import { create_demo } from '../src/demo';

test('live chat starts without a file or check, and demo is explicit', () => {
	expect(parse_launch([], '/project')).toEqual({
		kind: 'live',
		cwd: '/project',
	});
	expect(parse_launch(['--workspace', 'repo'], '/project')).toEqual({
		kind: 'live',
		cwd: '/project/repo',
	});
	expect(parse_launch(['--demo'], '/project')).toEqual({
		kind: 'demo',
	});
	expect(() => parse_launch(['a.ts'], '/project')).toThrow('COMMAND');
	expect(
		parse_launch(
			[
				'--workspace',
				'repo',
				'a b.ts',
				'--',
				'bun',
				'test',
				'a b.test.ts',
			],
			'/project',
		),
	).toEqual({
		kind: 'live',
		cwd: '/project/repo',
		target: {
			path: 'a b.ts',
			command: ['bun', 'test', 'a b.test.ts'],
		},
	});
});

test('in-chat targets preserve literal command arguments without shell expansion', () => {
	expect(
		parse_target(`'a b.ts' -- bun test "a b.test.ts" '$HOME' ''`),
	).toEqual({
		path: 'a b.ts',
		command: ['bun', 'test', 'a b.test.ts', '$HOME', ''],
	});
	expect(() => parse_target('greet.ts')).toThrow('COMMAND');
	expect(() => parse_target('greet.ts -- pnpm "check')).toThrow(
		'Unfinished',
	);
});

test('demo chats without reading its selected file, recalls a turn, then reviews and checks a real edit', async () => {
	const demo = await create_demo();
	try {
		const workspace = await local_workspace(
			demo.cwd,
			demo.path,
			demo.command,
		);
		const read = mock((path: string) => workspace.read(path));
		const chat = createConversation(demo.model, {
			path: demo.path,
			command: 'bun test greet.test.ts',
			harness: createHarness(demo.model, { ...workspace, read }),
		});
		try {
			await chat.send('hello');
			await chat.send('what did I just ask?');
			expect(chat.getState().messages.at(-1)?.text).toBe(
				'Your previous message was: hello',
			);
			expect(read).not.toHaveBeenCalled();
			await chat.send('edit the greeting');
			expect(chat.getState().edit?.phase).toBe('review');
			await chat.approve();
			expect(chat.getState()).toMatchObject({
				phase: 'idle',
				edit: { phase: 'checked', result: { exitCode: 0 } },
			});
		} finally {
			chat.dispose();
		}
	} finally {
		await demo.cleanup();
	}
});
