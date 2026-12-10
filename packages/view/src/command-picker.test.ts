import { expect, test } from 'vite-plus/test';
import {
	check_box,
	completed_command,
	is_command_start,
	matching_options,
	named_command,
	picker_start,
	step_picker,
} from './command-picker.ts';
import { picker_footer } from './wording/picker.ts';

const commands = [
	{ id: 'help', label: '/help', description: 'Browse', args: false },
	{ id: 'model', label: '/model', description: 'Pick', args: true },
	{ id: 'mcp', label: '/mcp', description: 'Servers', args: false },
];

test('a typed / filters commands by the start of their name', () => {
	const ids = (filter: string) =>
		matching_options(commands, filter).map((c) => c.id);

	expect(ids('/')).toEqual(['help', 'model', 'mcp']);
	expect(ids('/m')).toEqual(['model', 'mcp']);
	expect(ids('/M')).toEqual(['model', 'mcp']);
	expect(ids('/elp')).toEqual([]);
	expect(ids('/zzz')).toEqual([]);
});

test('other choices match their label and search words anywhere', () => {
	const choices = [
		{ id: 'a', label: 'Sonnet', description: '', search: 'claude' },
		{ id: 'b', label: 'Opus', description: '' },
	];

	expect(matching_options(choices, 'laud').map((c) => c.id)).toEqual([
		'a',
	]);

	expect(matching_options(choices, 'PU').map((c) => c.id)).toEqual([
		'b',
	]);
});

test('the selection wraps at both ends and is -1 with nothing to pick', () => {
	expect(step_picker(0, 1, 3)).toBe(1);
	expect(step_picker(2, 1, 3)).toBe(0);
	expect(step_picker(0, -1, 3)).toBe(2);
	expect(step_picker(-1, 1, 3)).toBe(1);
	expect(step_picker(0, 1, 0)).toBe(-1);
});

test('the window scrolls only once the selection passes its last row', () => {
	expect(picker_start(0, 8)).toBe(0);
	expect(picker_start(7, 8)).toBe(0);
	expect(picker_start(8, 8)).toBe(1);
});

test('check boxes show for checkable choices only', () => {
	expect(check_box(true)).toBe('[x] ');
	expect(check_box(false)).toBe('[ ] ');
	expect(check_box(undefined)).toBe('');
});

test('a command completes to its name, with a space when it takes arguments', () => {
	expect(completed_command(commands[0])).toBe('/help');
	expect(completed_command(commands[1])).toBe('/model ');
});

test('a draft starts a command name only while it is / and no space', () => {
	expect(is_command_start('/')).toBe(true);
	expect(is_command_start('/mo')).toBe(true);
	expect(is_command_start('/model ')).toBe(false);
	expect(is_command_start('hi /')).toBe(false);
	expect(is_command_start('')).toBe(false);
});

test('a draft names a command by its first word, and an unlisted one is none', () => {
	expect(named_command(commands, '/model gpt')?.id).toBe('model');
	expect(named_command(commands, ' /help')?.id).toBe('help');
	expect(named_command(commands, '/nope')).toBeUndefined();
	expect(named_command(commands, 'say /help')).toBeUndefined();
});

test('the footer names the keys the picker has', () => {
	expect(picker_footer({})).toBe(
		'↑/↓ browse · Enter choose · Esc close',
	);

	expect(
		picker_footer({
			toggle: true,
			complete: true,
			legend: '* current',
		}),
	).toBe(
		'↑/↓ browse · Space toggle · Tab complete · Enter choose · Esc close · * current',
	);
});
