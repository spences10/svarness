import { expect, test } from 'bun:test';
import { testRender } from 'opentui-svelte';
import App from '../src/App.svelte';
import type { Harness, State } from '@sth/core';

function fixture() {
	let state: State = { phase: 'idle' };
	const listeners = new Set<(s: State) => void>();
	function publish(next: State) {
		state = next;
		for (const fn of listeners) fn(next);
	}
	const proposal = { path: 'notes.txt', before: 'old text\n', after: 'new text\n', summary: 'Replace the note.' };
	const instructions: string[][] = [];
	const approvals: (string | undefined)[] = [];
	const harness: Harness = {
		getState: () => state,
		subscribe(fn) { listeners.add(fn); return () => { listeners.delete(fn); }; },
		async start(path, instruction) {
			instructions.push([path, instruction]);
			publish({ phase: 'review', proposal });
		},
		async approve(after) {
			approvals.push(after);
			publish({ phase: 'checked', proposal, result: { command: 'bun check-note.ts', exitCode: 3, output: 'Missing title' } });
		},
		decline() { publish({ phase: 'declined', proposal }); },
		dispose() {}
	};
	return { harness, publish, proposal, instructions, approvals, listeners };
}

test('submit, edit the replacement, review it, accept, then decline the next turn', async () => {
	const f = fixture();
	const ui = await testRender(App, { width: 80, height: 20, kittyKeyboard: true,
		props: { harness: f.harness, path: 'notes.txt', mode: 'Fixture', command: 'bun check-note.ts' } });
	const keys = ui.mockInput;
	try {
		await keys.typeText('revise the note');
		keys.pressEnter();
		const frame = await ui.waitForFrame(s => s.includes('F3 Accept'));
		expect(frame).toContain('Check after acceptance: bun check-note.ts');
		expect(frame).toContain('- old text');
		expect(frame).toContain('+ new text');
		expect(frame).toContain('Replace the note.');
		expect(f.approvals).toEqual([]);

		keys.pressKey('F2');
		await ui.waitForFrame(s => s.includes('Full replacement') && s.includes('new text'));
		keys.pressKey('a', { ctrl: true });
		await keys.typeText('edited');
		keys.pressEnter();
		await keys.typeText('note');
		keys.pressKey('F2');
		await ui.waitForFrame(s => s.includes('+ edited') && s.includes('+ note') && !s.includes('+ new text'));
		expect(f.approvals).toEqual([]);
		keys.pressKey('F3');
		const result = await ui.waitForFrame(s => s.includes('Missing title'));
		expect(result).toContain('Command: bun check-note.ts');
		expect(result).toContain('Check failed');
		expect(result).toContain('Exit code: 3');
		expect(f.approvals).toEqual(['edited\nnote']);

		await keys.typeText('try again');
		keys.pressEnter();
		await ui.waitForFrame(s => s.includes('+ new text'));
		keys.pressKey('F4');
		await ui.waitForFrame(s => s.includes('Declined. No change applied.'));
		expect(f.instructions).toEqual([['notes.txt', 'revise the note'], ['notes.txt', 'try again']]);
		expect(f.approvals).toHaveLength(1);
	} finally {
		await ui.dispose();
	}
	expect(f.listeners.size).toBe(0);
});

test('stale and error states explain whether a change was applied', async () => {
	const f = fixture();
	const ui = await testRender(App, { width: 80, height: 18,
		props: { harness: f.harness, path: 'notes.txt', mode: 'Fixture' } });
	try {
		f.publish({ phase: 'stale', proposal: f.proposal });
		await ui.waitForFrame(s => s.includes('Stale proposal') && s.includes('Nothing applied') && s.includes('Enter submit'));
		f.publish({ phase: 'error', message: 'Check could not start', applied: true });
		await ui.waitForFrame(s => s.includes('Error: Check could not start') && s.includes('The edit was applied.'));
		f.publish({ phase: 'error', message: 'Could not plan', applied: false });
		await ui.waitForFrame(s => s.includes('Error: Could not plan') && s.includes('No change applied.'));
	} finally {
		await ui.dispose();
	}
});
