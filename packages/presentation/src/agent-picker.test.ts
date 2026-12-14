import { expect, test, vi } from 'vite-plus/test';
import { AgentPicker } from './agent-picker.svelte.ts';
import { agent_row } from './agents.ts';

const actions = () => ({
	parent: vi.fn(),
	open: vi.fn(),
	stop: vi.fn(),
	hide: vi.fn(),
});

test('parent is reachable with no agents and cannot be stopped or hidden', () => {
	const picker = new AgentPicker(() => []);
	const handlers = actions();
	picker.show(undefined, true);

	for (const key of ['up', 'down', 'x', 'h'])
		picker.key(key, handlers);
	expect(picker.parent_selected).toBe(true);
	expect(picker.hint).toContain('Enter return');
	picker.key('return', handlers);
	expect(handlers.parent).toHaveBeenCalledOnce();
	expect(handlers.open).not.toHaveBeenCalled();
	expect(handlers.stop).not.toHaveBeenCalled();
	expect(handlers.hide).not.toHaveBeenCalled();
	picker.key('escape', handlers);
	picker.show();
	expect(picker.has_parent).toBe(false);
	expect(picker.selected).toBeUndefined();
	picker.key('return', handlers);
	expect(handlers.parent).toHaveBeenCalledOnce();
});

test('parent sits above agent rows without changing their identity or index', () => {
	const picker = new AgentPicker(() => [
		agent_row({ name: 'parent', status: 'running', finished: false }),
	]);

	const handlers = actions();
	picker.show('parent', true);
	expect(picker.selected).toBe(0);
	picker.key('up', handlers);
	expect(picker.selected).toBeUndefined();
	expect(picker.parent_selected).toBe(true);
	picker.key('down', handlers);
	picker.key('return', handlers);
	expect(handlers.open).toHaveBeenCalledWith('parent');
	expect(handlers.parent).not.toHaveBeenCalled();
});
