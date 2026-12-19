import type {
	ExtensionJsonObject,
	ExtensionReplay,
	ExtensionReplayRequest,
	HarnessApi,
} from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import workflows from './extension.ts';

const case_name_pattern = '^[a-z][a-z-]+$';

function setup() {
	const bind = vi.fn<ExtensionReplay['bind']>(({ tool }) => ({
		...tool,
	}));
	const register_tool = vi.fn<HarnessApi['register_tool']>();
	workflows({
		register_command: vi.fn(),
		register_tool,
		replay: {
			case_name_pattern,
			actions: ['inspect', 'capture', 'verify', 'preview', 'run'],
			bind,
		},
	});
	return {
		binding: bind.mock.calls[0][0],
		bound: bind.mock.results[0].value,
		tools: register_tool.mock.calls.map(([tool]) => tool),
	};
}

test('registers the bound replay descriptor and links it to the advice tool', () => {
	const { binding, bound, tools } = setup();
	expect(tools.map(({ name }) => name)).toEqual([
		'workflow_advice',
		'workflow',
	]);
	expect(binding.advice).toBe(tools[0].name);
	expect(tools[1]).toBe(bound);
	expect(bound).not.toHaveProperty('run');
	expect(bound).toMatchObject({
		inherit: false,
		description: expect.stringContaining(
			'Only run makes paid model calls; use it only when the user requests a run.',
		),
		parameters: {
			type: 'object',
			additionalProperties: false,
			required: ['action'],
			properties: {
				action: {
					enum: ['inspect', 'capture', 'verify', 'preview', 'run'],
				},
				case_name: { pattern: case_name_pattern },
				check: { type: 'array', items: { type: 'string' } },
				attempts: { type: 'integer', minimum: 1 },
			},
		},
	});
});

test('malformed options identify the field instead of selecting a trial', () => {
	const { binding } = setup();
	const invalid: ExtensionJsonObject[] = [
		{ workspace: '/other' },
		{ approve: true },
		{ action: 'execute' },
		{ case_name: '--approve' },
		{ case_name: '123' },
		{ strategy: '../other' },
		{ checkpoint: '../other' },
		{ attempts: 0 },
		{ turn: 1.5 },
		{ models: [] },
		{ check: 'node --test' },
		{ check: [] },
	];
	for (const args of invalid)
		expect(
			binding.parse({ action: 'run', case_name: 'fix', ...args }),
		).toEqual({
			problem: `Invalid workflow arguments: ${Object.keys(args)[0]}`,
		});
	expect(binding.parse({})).toEqual({
		problem: 'Invalid workflow arguments: action',
	});
	for (const action of ['capture', 'preview', 'verify', 'run'])
		expect(binding.parse({ action, case_name: null })).toEqual({
			problem:
				'Choose one case_name. Use inspect to find saved cases.',
		});
});

test('passes through the selected replay and shows a trial receipt only for an explicit run', () => {
	const { binding } = setup();
	const requests: ExtensionReplayRequest[] = [
		{
			action: 'inspect',
			turn: 3,
			model_query: 'fast',
			case_name: null,
		},
		{
			action: 'capture',
			case_name: 'again',
			turn: 3,
			check: ['node', '--test', 'with spaces.ts', ''],
		},
		{
			action: 'preview',
			case_name: 'fix',
			models: ['current', 'script/fast'],
			attempts: 2,
			skill: 'design',
		},
		{ action: 'verify', case_name: 'fix', checkpoint: 'failed' },
		{
			action: 'run',
			case_name: 'fix',
			strategy: 'team',
			optimize: true,
			cheaper: 'script/fast',
			save_best: 'winner',
			record_checkpoints: 'retries',
		},
	];
	for (const request of requests) {
		expect(binding.parse(request)).toEqual(request);
		expect(binding.shown?.(request)).toBe(
			request.action === 'run'
				? 'Workflow trial · fix · results in .svarness/eval-results/'
				: undefined,
		);
	}
});
