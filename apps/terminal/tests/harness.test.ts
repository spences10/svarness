import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import { createConversation, type ChatModel, type ChatReply, type Harness, type State } from '@sth/core';
import App from '../src/App.svelte';
import { themes } from '../src/theme';

function fixture(model?: ChatModel) {
	const proposal = { path: 'notes.txt', before: 'old text\n', after: 'new text\n', summary: 'Replace the note.' };
	let state: State = { phase: 'idle' };
	const listeners = new Set<(s: State) => void>();
	const approvals: (string | undefined)[] = [];
	const instructions: string[] = [];
	const command = 'bun check-note.ts';
	function publish(next: State) { state = next; for (const fn of listeners) fn(next); }
	const harness: Harness = {
		getState: () => state,
		subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
		async start(_path, instruction) {
			instructions.push(instruction);
			publish({ phase: 'review', proposal });
		},
		async approve(after) {
			approvals.push(after);
			publish({ phase: 'checked', proposal, result: { command, exitCode: 3, output: 'Missing title' } });
		},
		decline() { publish({ phase: 'declined', proposal }); },
		dispose() {}
	};
	const conversation = createConversation(model ?? {
		async reply(messages, _target, stream) {
			stream('Here is my **proposal**.');
			return { kind: 'edit', instruction: messages.at(-1)!.text };
		}
	}, { path: proposal.path, command, harness });
	return { conversation, harness, instructions, approvals, publish, proposal };
}

async function mount(conversation: ReturnType<typeof createConversation>, configure = async (_spec: string) => {}) {
	return testRender(App, { width: 84, height: 24, kittyKeyboard: true, props: { conversation, mode: 'Offline fixture', configure } });
}

test('streamed Markdown, scrolled transcript and draft survive updates and the theme picker', async () => {
	let stream!: (delta: string) => void;
	let finish!: (reply: ChatReply) => void;
	const requests: string[] = [];
	const f = fixture({ async reply(messages, _target, delta) {
		requests.push(messages.at(-1)!.text);
		if (requests.length > 1) { delta('Done.'); return { kind: 'answer' }; }
		stream = delta;
		return new Promise<ChatReply>(done => { finish = done; });
	} });
	const ui = await mount(f.conversation);
	const keys = ui.mockInput;
	try {
		await keys.typeText('Explain this'); keys.pressEnter();
		await ui.waitForFrame(s => s.includes('Thinking…') && s.includes('Replying…'));
		stream('## Outline\n\nSome **bold** and `inline` text.\n\n');
		const markdown = await ui.waitForFrame(s => s.includes('Some bold and inline text.'));
		expect(markdown).not.toContain('**bold**');
		await keys.typeText('next question'); keys.pressEnter();
		expect(requests).toEqual(['Explain this']);
		stream(Array.from({ length: 45 }, (_, i) => `- Point ${i}`).join('\n') + '\n\nEnd marker.\n\n');
		await ui.waitForFrame(s => s.includes('End marker.'));
		keys.pressKey('\x1b[5~'); // PageUp's terminal sequence
		const back = await ui.waitForFrame(s => s.includes('Point') && !s.includes('End marker.'));
		const anchor = back.match(/Point \d+/)![0];
		stream('Another **chunk**.\n\n');
		await ui.waitForFrame(s => s.includes(anchor) && s.includes('next question'));
		keys.pressKey('F6');
		await ui.waitForFrame(s => s.includes(themes[1].name));
		keys.pressArrow('down'); keys.pressEnter();
		await ui.waitForFrame(s => s.includes('F6 theme: ' + themes[1].name) && s.includes('next question') && s.includes(anchor));
		finish({ kind: 'answer' });
		await ui.waitForFrame(s => s.includes('Ready'));
		await keys.typeText('!'); keys.pressEnter();
		await ui.waitForFrame(s => s.includes('Done.'));
		expect(requests).toEqual(['Explain this', 'next question!']);
	} finally { await ui.dispose(); f.conversation.dispose(); }
});

test('review in chat, amend and accept, show the failed check, then decline another proposal', async () => {
	const f = fixture();
	const ui = await mount(f.conversation);
	const keys = ui.mockInput;
	try {
		await keys.typeText('revise the note'); keys.pressEnter();
		const review = await ui.waitForFrame(s => s.includes('F3 Accept'));
		for (const value of ['Here is my proposal.', 'Check after acceptance: bun check-note.ts', '- old text', '+ new text', 'Replace the note.']) expect(review).toContain(value);
		keys.pressKey('F6');
		await ui.waitForFrame(s => s.includes(themes[1].name));
		keys.pressKey('F3'); keys.pressKey('F4'); keys.pressEscape();
		await ui.waitForFrame(s => s.includes('F3 Accept'));
		expect(f.approvals).toEqual([]);
		keys.pressKey('F2');
		await ui.waitForFrame(s => s.includes('Full replacement'));
		keys.pressKey('a', { ctrl: true });
		await keys.typeText('edited'); keys.pressEnter(); await keys.typeText('note');
		keys.pressKey('F2');
		await ui.waitForFrame(s => s.includes('+ edited') && s.includes('+ note'));
		keys.pressKey('F3');
		const result = await ui.waitForFrame(s => s.includes('Missing title'));
		for (const value of ['Command: bun check-note.ts', 'Check failed', 'Exit code: 3', 'not rolled back']) expect(result).toContain(value);
		expect(f.approvals).toEqual(['edited\nnote']);
		await keys.typeText('try again'); keys.pressEnter();
		await ui.waitForFrame(s => s.includes('+ new text'));
		keys.pressKey('F4');
		await ui.waitForFrame(s => s.includes('Declined. No change applied.'));
		expect(f.instructions).toEqual(['revise the note', 'try again']);
		expect(f.approvals).toHaveLength(1);
	} finally { await ui.dispose(); f.conversation.dispose(); }
});

test('/target passes the quoted specification directly and keeps invalid commands editable', async () => {
	const specs: string[] = [];
	const f = fixture();
	const ui = await mount(f.conversation, async spec => {
		specs.push(spec);
		if (!spec) throw Error('Expected a path and check');
		f.conversation.setTarget({ path: 'nested/a b.txt', command: 'bun test', harness: f.harness });
	});
	try {
		await ui.mockInput.typeText('/target'); ui.mockInput.pressEnter();
		await ui.waitForFrame(s => s.includes('Target not changed') && s.includes('Expected a path'));
		const spec = '"nested/a b.txt" -- bun test';
		await ui.mockInput.typeText(' ' + spec); ui.mockInput.pressEnter();
		await ui.waitForFrame(s => s.includes('Target · nested/a b.txt') && !s.includes('Target not changed'));
		expect(specs).toEqual(['', spec]);
		expect(f.conversation.getState().messages).toEqual([]);
	} finally { await ui.dispose(); f.conversation.dispose(); }
});

test('a failed chat request restores the unsent draft without replacing newer typing', async () => {
	let reject!: (error: Error) => void;
	const f = fixture({ reply() { return new Promise<ChatReply>((_resolve, fail) => { reject = fail; }); } });
	const ui = await mount(f.conversation);
	try {
		await ui.mockInput.typeText('original question'); ui.mockInput.pressEnter();
		await ui.waitForFrame(s => s.includes('Replying…'));
		reject(Error('Unavailable'));
		await ui.waitForFrame(s => s.includes('Request failed · Unavailable') && s.includes('original question'));
		ui.mockInput.pressEnter();
		await ui.waitForFrame(s => s.includes('Replying…'));
		await ui.mockInput.typeText('new draft');
		reject(Error('Still unavailable'));
		await ui.waitForFrame(s => s.includes('Still unavailable') && s.includes('new draft') && !s.includes('original question'));
	} finally { await ui.dispose(); f.conversation.dispose(); }
});

test('stale files and tool errors report whether the edit was applied', async () => {
	const f = fixture();
	const ui = await mount(f.conversation);
	async function begin() {
		await ui.mockInput.typeText('edit'); ui.mockInput.pressEnter();
		await ui.waitForFrame(s => s.includes('F3 Accept'));
	}
	try {
		await begin(); f.publish({ phase: 'stale', proposal: f.proposal });
		await ui.waitForFrame(s => s.includes('Stale proposal') && s.includes('Nothing applied'));
		await begin(); f.publish({ phase: 'error', message: 'Check could not start', applied: true });
		await ui.waitForFrame(s => s.includes('Check could not start') && s.includes('The edit was applied.'));
		await begin(); f.publish({ phase: 'error', message: 'Could not plan', applied: false });
		await ui.waitForFrame(s => s.includes('Could not plan') && s.includes('No change applied.'));
	} finally { await ui.dispose(); f.conversation.dispose(); }
});
