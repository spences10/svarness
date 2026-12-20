import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { agent_chat, Child } from './agent.svelte.ts';
import { ConversationNav } from './nav.svelte.ts';

function view() {
	const child = new Child(
		{ name: 'reviewer', task: 'review' },
		{ model: { reply: async () => {} } },
	);

	onTestFinished(() => child.dispose());

	return { child, send: vi.fn(), back: vi.fn() };
}

test('Esc restores the parent before returning control to the extension', () => {
	const nav = new ConversationNav(vi.fn());
	const target = view();
	const escape = { name: 'escape', ctrl: false, meta: false };
	expect(nav.key(escape, '')).toBe(false);
	nav.show(target);
	expect(nav.conversation).toBe(agent_chat(target.child));
	const undo = { ...escape, name: 'z', ctrl: true };
	expect(nav.key(undo, '')).toBe(true);
	expect(nav.key(undo, 'editing')).toBe(false);
	target.back.mockImplementation(() =>
		expect(nav.viewed).toBeUndefined(),
	);
	expect(nav.key(escape, 'editing')).toBe(true);
	expect(target.back).toHaveBeenCalledOnce();
});

test('only successful delivery clears the draft, and only the current view owns navigation', () => {
	const nav = new ConversationNav(vi.fn());
	const old = new AbortController();
	const current = new AbortController();
	const target = view();
	const clear = vi.fn();
	nav.show(view(), old.signal);
	nav.show(target, current.signal);
	old.abort();
	expect(nav.send('review again', clear)).toBeUndefined();
	expect(target.send).toHaveBeenCalledWith('review again');
	target.send.mockImplementation(() => {
		throw new Error('closed');
	});
	expect(nav.send('more', clear)).toBe('closed');
	expect(clear).toHaveBeenCalledOnce();
	current.abort();
	expect(nav.conversation).toBeUndefined();
	expect(target.back).not.toHaveBeenCalled();
});
