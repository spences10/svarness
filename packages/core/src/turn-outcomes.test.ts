import { expect, test } from 'vite-plus/test';
import {
	Conversation,
	type ChatModel,
	type CheckResult,
	type TurnOutcome,
	type WorkspaceWriter,
} from './index.ts';

function memory_writer(files: Record<string, string>) {
	const writer: WorkspaceWriter = {
		async resolve(path) {
			return { path };
		},
		async snapshot(path) {
			return files[path] ?? null;
		},
		async write(path, before, after) {
			if ((files[path] ?? null) !== before) return 'stale';
			files[path] = after;

			return 'applied';
		},
		async remove(path, expected) {
			if (files[path] !== expected) return 'stale';
			delete files[path];

			return 'applied';
		},
	};

	return writer;
}

// A model that edits a.ts to the prompt's text and records what the
// conversation tells it about each turn's outcome.
function recording(files: Record<string, string>) {
	const outcomes: [number, TurnOutcome][] = [];

	const model: ChatModel = {
		async reply({ messages, on_change }) {
			const text = messages.at(-1)!.text;

			if (text !== 'talk')
				await on_change!({
					path: 'a.ts',
					old_text: files['a.ts'],
					new_text: text,
				});
		},
		outcome: (ordinal, outcome) => outcomes.push([ordinal, outcome]),
	};

	return { model, outcomes };
}

function worked(
	checker?: (signal: AbortSignal) => Promise<CheckResult>,
	check: () => string[] | undefined = () => ['pnpm', 'test'],
) {
	const files = { 'a.ts': 'zero' };
	const { model, outcomes } = recording(files);

	const chat = new Conversation({
		model,
		writer: memory_writer(files),
		...(checker && {
			checker: (_, signal) => checker(signal),
			check,
		}),
	});

	return { chat, files, outcomes };
}

const result = (code: number | null): CheckResult => ({
	command: 'pnpm test',
	exitCode: code,
	output: 'out',
});

test('a passed check is reported on the turn it ran after', async () => {
	const { chat, outcomes } = worked(async () => result(0));
	await chat.send('one');
	await chat.send('two');

	expect(outcomes.map(([ordinal, o]) => [ordinal, o.type])).toEqual([
		[0, 'check'],
		[1, 'check'],
	]);

	expect(outcomes[1][1]).toMatchObject({
		command: 'pnpm test',
		status: 'passed',
		exit_code: 0,
		output: 'out',
	});
});

test('a failed check and one that was killed are failed', async () => {
	const { chat, outcomes } = worked(async () => result(2));
	await chat.send('one');

	const killed = worked(async () => result(null));
	await killed.chat.send('one');

	expect(outcomes[0][1]).toMatchObject({
		status: 'failed',
		exit_code: 2,
	});

	expect(killed.outcomes[0][1]).toMatchObject({
		status: 'failed',
		exit_code: null,
	});
});

test('a check that throws is failed, with the message as its output', async () => {
	const { chat, outcomes } = worked(async () => {
		throw new Error('spawn pnpm ENOENT');
	});

	await chat.send('one');

	expect(outcomes[0][1]).toMatchObject({
		status: 'failed',
		exit_code: null,
		output: 'spawn pnpm ENOENT',
	});
});

test('a check stopped with the turn is aborted, even when it settles late', async () => {
	const started = Promise.withResolvers<void>();

	const { chat, outcomes } = worked((signal) => {
		started.resolve();

		return new Promise((resolve) =>
			signal.addEventListener('abort', () => resolve(result(null))),
		);
	});

	const sent = chat.send('one');
	await started.promise;
	chat.stop();
	await sent;

	expect(outcomes).toHaveLength(1);
	expect(outcomes[0][1]).toMatchObject({
		status: 'aborted',
		exit_code: null,
	});
});

test('a check that rejects after the stop is aborted', async () => {
	const started = Promise.withResolvers<void>();

	const { chat, outcomes } = worked((signal) => {
		started.resolve();

		return new Promise((_, reject) =>
			signal.addEventListener('abort', () =>
				reject(new Error('aborted')),
			),
		);
	});

	const sent = chat.send('one');
	await started.promise;
	chat.stop();
	await sent;

	expect(outcomes[0][1]).toMatchObject({ status: 'aborted' });
});

test('no check ran: nothing is reported', async () => {
	const { chat, outcomes } = worked(
		async () => result(0),
		() => [],
	);

	await chat.send('one');
	expect(outcomes).toEqual([]);

	const talk = worked(async () => result(0));
	await talk.chat.send('talk');
	expect(talk.outcomes).toEqual([]);
});

test('undo reports the turn it reverted, and nothing when nothing was reverted', async () => {
	const { chat, outcomes } = worked();
	await chat.send('one');
	await chat.send('talk');
	await chat.undo();

	expect(outcomes).toEqual([
		[
			0,
			{
				type: 'revert',
				kind: 'undo',
				files: true,
				reverted: 1,
				stale: 0,
				failed: 0,
			},
		],
	]);

	await chat.undo();
	expect(outcomes).toHaveLength(1);
});

test('rewind reports every dropped turn, with whether files were reverted', async () => {
	const { chat, outcomes } = worked();
	await chat.send('one');
	await chat.send('two');
	await chat.send('talk');
	await chat.rewind(1, { files: true });

	expect(outcomes.map(([ordinal, o]) => [ordinal, o])).toEqual([
		[
			1,
			{
				type: 'revert',
				kind: 'rewind',
				files: true,
				reverted: 1,
				stale: 0,
				failed: 0,
			},
		],
		[
			2,
			{
				type: 'revert',
				kind: 'rewind',
				files: true,
				reverted: 1,
				stale: 0,
				failed: 0,
			},
		],
	]);

	outcomes.length = 0;
	await chat.rewind(0, { files: false });

	expect(outcomes).toEqual([
		[
			0,
			{
				type: 'revert',
				kind: 'rewind',
				files: false,
				reverted: 0,
				stale: 0,
				failed: 0,
			},
		],
	]);
});
