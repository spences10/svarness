import {
	createConversation,
	type ChatModel,
	type ChatReply,
	type Harness,
	type State,
} from '@sth/core';
import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { testRender } from 'opentui-svelte';
import App from '../src/App.svelte';
import { create_demo } from '../src/demo';
import type { AppServices } from '../src/services';
import { themes } from '../src/theme';

function fixture(model?: ChatModel) {
	const proposal = {
		path: 'notes.txt',
		before: 'old text\n',
		after: 'new text\n',
		summary: 'Replace the note.',
	};
	let state: State = { phase: 'idle' };
	const listeners = new Set<(s: State) => void>();
	const approvals: (string | undefined)[] = [];
	const instructions: string[] = [];
	const command = 'bun check-note.ts';
	function publish(next: State) {
		state = next;
		for (const fn of listeners) fn(next);
	}
	const harness: Harness = {
		getState: () => state,
		subscribe(fn) {
			listeners.add(fn);
			return () => {
				listeners.delete(fn);
			};
		},
		async start(_path, instruction) {
			instructions.push(instruction);
			publish({ phase: 'review', proposal });
		},
		async approve(after) {
			approvals.push(after);
			publish({
				phase: 'checked',
				proposal,
				result: { command, exitCode: 3, output: 'Missing title' },
			});
		},
		decline() {
			publish({ phase: 'declined', proposal });
		},
		dispose() {},
	};
	const conversation = createConversation(
		model ?? {
			async reply(messages, _target, stream) {
				stream('Here is my **proposal**.');
				return { kind: 'edit', instruction: messages.at(-1)!.text };
			},
		},
		{ path: proposal.path, command, harness },
	);
	return {
		conversation,
		harness,
		instructions,
		approvals,
		publish,
		proposal,
	};
}

async function mount(
	conversation: ReturnType<typeof createConversation>,
	configure = async (_spec: string) => {},
	services?: AppServices,
) {
	return testRender(App, {
		width: 84,
		height: 24,
		kittyKeyboard: true,
		props: {
			conversation,
			mode: 'Offline fixture',
			configure,
			services,
		},
	});
}

test('asking for a file at the root opens a create review without a target and writes only on approval', async () => {
	const demo = await create_demo();
	const chat = createConversation(
		demo.model,
		undefined,
		demo.tools.prepare_create,
	);
	const ui = await mount(chat);
	const keys = ui.mockInput;
	const file = Bun.file(join(demo.cwd, 'NOTES.md'));
	try {
		const ask = async () => {
			await keys.typeText('make a file in the root of the project');
			keys.pressEnter();
			await ui.waitForFrame(
				(s) =>
					s.includes('Create file · NOTES.md') &&
					s.includes('# Notes'),
			);
			expect(await file.exists()).toBe(false);
		};
		await ask();
		keys.pressKey('F4');
		await ui.waitForFrame((s) => s.includes('Declined.'));
		await ask();
		keys.pressKey('F3');
		await ui.waitForFrame((s) => s.includes('Created NOTES.md.'));
		expect(await file.text()).toBe('# Notes\n');
		expect(chat.getState().target).toBeUndefined();
	} finally {
		await ui.dispose();
		chat.dispose();
		await demo.cleanup();
	}
});

test('streamed Markdown, scrolled transcript and draft survive updates and the theme picker', async () => {
	let stream!: (delta: string) => void;
	let finish!: (reply: ChatReply) => void;
	let activity!: (name: string) => void;
	const requests: string[] = [];
	const f = fixture({
		async reply(messages, _target, delta, _signal, on_tool) {
			activity = on_tool!;
			requests.push(messages.at(-1)!.text);
			if (requests.length > 1) {
				delta('Done.');
				return { kind: 'answer' };
			}
			stream = delta;
			return new Promise<ChatReply>((done) => {
				finish = done;
			});
		},
	});
	const ui = await mount(f.conversation);
	const keys = ui.mockInput;
	try {
		await keys.typeText('Explain this');
		keys.pressEnter();
		await ui.waitForFrame(
			(s) => s.includes('Thinking…') && s.includes('Replying…'),
		);
		activity('read');
		await ui.waitForFrame((s) => s.includes('Using read'));
		stream('## Outline\n\nSome **bold** and `inline` text.\n\n');
		const markdown = await ui.waitForFrame((s) =>
			s.includes('Some bold and inline text.'),
		);
		expect(markdown).not.toContain('**bold**');
		await keys.typeText('next question');
		keys.pressEnter();
		expect(requests).toEqual(['Explain this']);
		stream(
			Array.from({ length: 45 }, (_, i) => `- Point ${i}`).join(
				'\n',
			) + '\n\nEnd marker.\n\n',
		);
		await ui.waitForFrame((s) => s.includes('End marker.'));
		keys.pressKey('\x1b[5~'); // PageUp's terminal sequence
		const back = await ui.waitForFrame(
			(s) => s.includes('Point') && !s.includes('End marker.'),
		);
		const anchor = back.match(/Point \d+/)![0];
		stream('Another **chunk**.\n\n');
		await ui.waitForFrame(
			(s) => s.includes(anchor) && s.includes('next question'),
		);
		keys.pressKey('F6');
		await ui.waitForFrame((s) => s.includes(themes[1].name));
		keys.pressArrow('down');
		keys.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('F6 theme: ' + themes[1].name) &&
				s.includes('next question') &&
				s.includes(anchor),
		);
		finish({ kind: 'answer' });
		await ui.waitForFrame((s) => s.includes('Ready'));
		await keys.typeText('!');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('Done.'));
		expect(requests).toEqual(['Explain this', 'next question!']);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('review in chat, amend and accept, show the failed check, then decline another proposal', async () => {
	const f = fixture();
	const ui = await mount(f.conversation);
	const keys = ui.mockInput;
	try {
		await keys.typeText('revise the note');
		keys.pressEnter();
		const review = await ui.waitForFrame((s) =>
			s.includes('F3 Accept'),
		);
		for (const value of [
			'Here is my proposal.',
			'Check after acceptance: bun check-note.ts',
			'- old text',
			'+ new text',
			'Replace the note.',
		])
			expect(review).toContain(value);
		keys.pressKey('F6');
		await ui.waitForFrame((s) => s.includes(themes[1].name));
		keys.pressKey('F3');
		keys.pressKey('F4');
		keys.pressEscape();
		await ui.waitForFrame((s) => s.includes('F3 Accept'));
		expect(f.approvals).toEqual([]);
		keys.pressKey('F2');
		await ui.waitForFrame((s) => s.includes('Full replacement'));
		keys.pressKey('a', { ctrl: true });
		await keys.typeText('edited');
		keys.pressEnter();
		await keys.typeText('note');
		keys.pressKey('F2');
		await ui.waitForFrame(
			(s) => s.includes('+ edited') && s.includes('+ note'),
		);
		keys.pressKey('F3');
		const result = await ui.waitForFrame((s) =>
			s.includes('Missing title'),
		);
		for (const value of [
			'Command: bun check-note.ts',
			'Check failed',
			'Exit code: 3',
			'not rolled back',
		])
			expect(result).toContain(value);
		expect(f.approvals).toEqual(['edited\nnote']);
		await keys.typeText('try again');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('+ new text'));
		keys.pressKey('F4');
		await ui.waitForFrame((s) =>
			s.includes('Declined. No change applied.'),
		);
		expect(f.instructions).toEqual(['revise the note', 'try again']);
		expect(f.approvals).toHaveLength(1);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('/target passes the quoted specification directly and keeps invalid commands editable', async () => {
	const specs: string[] = [];
	const f = fixture();
	const ui = await mount(f.conversation, async (spec) => {
		specs.push(spec);
		if (!spec) throw Error('Expected a path and check');
		f.conversation.setTarget({
			path: 'nested/a b.txt',
			command: 'bun test',
			harness: f.harness,
		});
	});
	try {
		await ui.mockInput.typeText('/target');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('Target not changed') &&
				s.includes('Expected a path'),
		);
		const spec = '"nested/a b.txt" -- bun test';
		await ui.mockInput.typeText(' ' + spec);
		ui.mockInput.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('Target · nested/a b.txt') &&
				!s.includes('Target not changed'),
		);
		expect(specs).toEqual(['', spec]);
		expect(f.conversation.getState().messages).toEqual([]);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('slash discovery filters without losing focus, accepts mouse and keyboard choices, and runs code locally', async () => {
	const f = fixture();
	const code: string[] = [],
		saved: string[] = [];
	const ui = await mount(f.conversation, undefined, {
		async listFiles() {
			return { entries: [], omitted: false };
		},
		initialTheme: themes[1].name,
		chooseTheme(name) {
			saved.push(name);
		},
		listSessions: () => [],
		resumeSession() {},
		newSession() {},
		async runCode(js) {
			code.push(js);
			return 'local result';
		},
	});
	const keys = ui.mockInput;
	try {
		await ui.waitForFrame((s) =>
			s.includes('F6 theme: ' + themes[1].name),
		);
		await keys.typeText('/');
		await ui.waitForFrame(
			(s) => s.includes('/help ·') && s.includes('/codemode ·'),
		);
		keys.pressEscape();
		await ui.waitForFrame((s) => !s.includes('/help ·'));
		await keys.typeText('co');
		const filtered = await ui.waitForFrame(
			(s) => s.includes('› /codemode ·') && !s.includes('/help ·'),
		);
		const rows = filtered.split('\n');
		const row = rows.findIndex((line) =>
			line.includes('› /codemode'),
		);
		await ui.mockMouse.click(rows[row].indexOf('/codemode'), row);
		await ui.waitForFrame(
			(s) => s.includes('/codemode') && !s.includes('/codemode ·'),
		);
		expect(code).toEqual([]);
		await keys.typeText('return await tools.list({path:"."})');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('Codemode result · local result'),
		);
		expect(code).toEqual(['return await tools.list({path:"."})']);
		await keys.typeText('/');
		await ui.waitForFrame((s) => s.includes('› /help'));
		keys.pressArrow('down');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes(`▶ ${themes[1].name}`));
		keys.pressArrow('up');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('F6 theme: ' + themes[0].name),
		);
		expect(saved).toEqual([themes[0].name]);
		await keys.typeText('/tools');
		keys.pressEnter();
		await ui.waitForFrame((s) =>
			s.includes('No shell, network or writes'),
		);
		expect(f.conversation.getState().messages).toEqual([]);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('Tab completes a slash command without running it; Enter still runs it', async () => {
	const specs: string[] = [];
	const f = fixture();
	const ui = await mount(f.conversation, async (spec) => {
		specs.push(spec);
	});
	try {
		await ui.mockInput.typeText('/ta');
		await ui.waitForFrame((s) => s.includes('› /target'));
		ui.mockInput.pressTab();
		await ui.waitForFrame(
			(s) => s.includes('/target') && !s.includes('› /target'),
		);
		expect(specs).toEqual([]);
		await ui.mockInput.typeText('src/a.ts -- bun test');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(() => specs.length === 1);
		expect(specs).toEqual(['src/a.ts -- bun test']);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('file picker navigates folders and inserts a quoted reference without changing the edit target or sending', async () => {
	const directories: string[] = [],
		messages: string[] = [];
	const f = fixture({
		async reply(turn, target) {
			expect(target).toBe('notes.txt');
			messages.push(turn.at(-1)!.text);
			return { kind: 'answer' };
		},
	});
	const ui = await mount(
		f.conversation,
		async () => {
			throw Error('Unexpected target change');
		},
		{
			initialTheme: '',
			chooseTheme() {},
			listSessions: () => [],
			resumeSession() {},
			newSession() {},
			async runCode() {
				return '';
			},
			async listFiles(directory) {
				directories.push(directory);
				return {
					entries:
						directory === '.'
							? ['README.md', 'my docs/']
							: ['about us.md'],
					omitted: false,
				};
			},
		},
	);
	const keys = ui.mockInput;
	try {
		await keys.typeText('ask me@example.org about  please');
		for (let i = 0; i < 7; i++) keys.pressArrow('left');
		await keys.typeText('@my');
		await ui.waitForFrame((s) => s.includes('› my docs/'));
		keys.pressTab();
		await ui.waitForFrame((s) => s.includes('› about us.md'));
		keys.pressEnter();
		await ui.waitForFrame(
			(s) =>
				!s.includes('Workspace files') &&
				s.includes('@"my docs/about us.md"'),
		);
		expect(directories).toEqual(['.', 'my docs/']);
		expect(messages).toEqual([]);
		keys.pressEnter();
		await ui.waitForFrame(() => messages.length === 1);
		expect(messages).toEqual([
			'ask me@example.org about @"my docs/about us.md" please',
		]);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('history searches message bodies, recovers from no matches and resumes by id; /new starts fresh', async () => {
	const f = fixture();
	const resumed: string[] = [];
	const queries: string[] = [];
	const sessions = [
		{ id: 'a', title: 'First question', updated: 1, body: 'Hello' },
		{
			id: 'b',
			title: 'Earlier thread',
			updated: 2,
			body: 'Look for the needle',
		},
	];
	const ui = await mount(f.conversation, undefined, {
		async listFiles() {
			return { entries: [], omitted: false };
		},
		initialTheme: '',
		chooseTheme() {},
		listSessions(query = '') {
			queries.push(query);
			return sessions
				.filter(
					({ title, body }) =>
						title.includes(query) || body.includes(query),
				)
				.map(({ id, title, updated }) => ({ id, title, updated }));
		},
		resumeSession(id) {
			resumed.push(id);
			f.conversation.restore([
				{ role: 'user', text: 'Restored note' },
			]);
		},
		newSession() {
			f.conversation.restore([]);
		},
		async runCode() {
			return '';
		},
	});
	try {
		await ui.mockInput.typeText('/history');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('Workspace history') &&
				s.includes('First question') &&
				s.includes('Earlier thread'),
		);
		expect(resumed).toEqual([]);
		await ui.mockInput.typeText('needlex');
		await ui.waitForFrame((s) => s.includes('No matches'));
		expect(queries.at(-1)).toBe('needlex');
		ui.mockInput.pressEnter();
		expect(resumed).toEqual([]);
		ui.mockInput.pressBackspace();
		await ui.waitForFrame(
			(s) =>
				s.includes('› Earlier thread') &&
				!s.includes('First question'),
		);
		expect(queries.at(-1)).toBe('needle');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('Restored note') &&
				!s.includes('Workspace history'),
		);
		expect(resumed).toEqual(['b']);
		await ui.mockInput.typeText('/new');
		ui.mockInput.pressEnter();
		await ui.waitForFrame(
			(s) =>
				s.includes('Started a new workspace session') &&
				!s.includes('Restored note'),
		);
		expect(f.conversation.getState().messages).toEqual([]);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('slash review actions are explicit and / remains literal in the patch editor', async () => {
	const f = fixture();
	const ui = await mount(f.conversation);
	const keys = ui.mockInput;
	async function choose(name: string) {
		await keys.typeText('/');
		await ui.waitForFrame(
			(s) => s.includes('› /amend') && s.includes('/approve ·'),
		);
		await keys.typeText(name);
		await ui.waitForFrame((s) => s.includes('› /' + name));
		keys.pressEnter();
	}
	try {
		await keys.typeText('please edit');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('F3 Accept'));
		await choose('amend');
		await ui.waitForFrame((s) => s.includes('Full replacement'));
		keys.pressKey('a', { ctrl: true });
		await keys.typeText('/approve is text');
		keys.pressEnter({ ctrl: true });
		await ui.waitForFrame((s) => s.includes('+ /approve is text'));
		expect(f.approvals).toEqual([]);
		await choose('approve');
		await ui.waitForFrame((s) => s.includes('Missing title'));
		expect(f.approvals).toEqual(['/approve is text']);
		await keys.typeText('once more');
		keys.pressEnter();
		await ui.waitForFrame((s) => s.includes('F3 Accept'));
		await choose('decline');
		await ui.waitForFrame((s) =>
			s.includes('Declined. No change applied.'),
		);
		expect(f.approvals).toHaveLength(1);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('a failed chat request restores the unsent draft without replacing newer typing', async () => {
	let reject!: (error: Error) => void;
	const f = fixture({
		reply() {
			return new Promise<ChatReply>((_resolve, fail) => {
				reject = fail;
			});
		},
	});
	const ui = await mount(f.conversation);
	try {
		await ui.mockInput.typeText('original question');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((s) => s.includes('Replying…'));
		reject(Error('Unavailable'));
		await ui.waitForFrame(
			(s) =>
				s.includes('Request failed · Unavailable') &&
				s.includes('original question'),
		);
		ui.mockInput.pressEnter();
		await ui.waitForFrame((s) => s.includes('Replying…'));
		await ui.mockInput.typeText('new draft');
		reject(Error('Still unavailable'));
		await ui.waitForFrame(
			(s) =>
				s.includes('Still unavailable') &&
				s.includes('new draft') &&
				!s.includes('original question'),
		);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});

test('stale files and tool errors report whether the edit was applied', async () => {
	const f = fixture();
	const ui = await mount(f.conversation);
	async function begin() {
		await ui.mockInput.typeText('edit');
		ui.mockInput.pressEnter();
		await ui.waitForFrame((s) => s.includes('F3 Accept'));
	}
	try {
		await begin();
		f.publish({ phase: 'stale', proposal: f.proposal });
		await ui.waitForFrame(
			(s) =>
				s.includes('Stale proposal') && s.includes('Nothing applied'),
		);
		await begin();
		f.publish({
			phase: 'error',
			message: 'Check could not start',
			applied: true,
		});
		await ui.waitForFrame(
			(s) =>
				s.includes('Check could not start') &&
				s.includes('The edit was applied.'),
		);
		await begin();
		f.publish({
			phase: 'error',
			message: 'Could not plan',
			applied: false,
		});
		await ui.waitForFrame(
			(s) =>
				s.includes('Could not plan') &&
				s.includes('No change applied.'),
		);
	} finally {
		await ui.dispose();
		f.conversation.dispose();
	}
});
