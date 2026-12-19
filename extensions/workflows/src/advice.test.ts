import type { ExtensionWorkflowAdvice } from 'svarness';
import { expect, test, vi } from 'vite-plus/test';
import { workflow_advice } from './advice.ts';
import workflows, { eval_command } from './extension.ts';

const case_name_pattern = '^[a-z-]+$';
const project = 'Project evals · latest comparison';
const history = 'Workspace history: tasks may differ.';
const signal = new AbortController().signal;

function ask(args: string, services: ExtensionWorkflowAdvice) {
	return eval_command(
		args,
		{ signal },
		{
			case_name_pattern,
			...services,
		},
	);
}

test('/eval works without replay', () => {
	const register_command = vi.fn();
	const register_tool = vi.fn();
	workflows({ register_command, register_tool });
	expect(register_command).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			name: 'eval',
			changes: true,
			takes_args: true,
		}),
	);
	expect(register_tool).not.toHaveBeenCalled();
});

test('turns and save use the bound command, not rewritten arguments', async () => {
	const replay = {
		turns: () => [{ turn: 1, preview: 'Turn' }],
		save_requested_case: vi.fn(async () => undefined),
	};
	const run = (args: string) =>
		eval_command(args, { signal, replay }, { case_name_pattern });

	expect((await run('turns')).sections[0].rows).toEqual([
		{ label: '1', value: 'Turn' },
	]);
	expect((await run('save example')).actions?.[0].command).toBe(
		'/eval save [name]',
	);
	expect(
		replay.save_requested_case,
	).toHaveBeenCalledExactlyOnceWith();
});

test('/eval shows the latest comparison and next steps without querying sessions', async () => {
	let reads = 0;

	const text = await ask('', {
		eval_advice: async () => project,
		model_history() {
			reads++;

			return history;
		},
	});

	expect(text.sections[0].text).toBe(project);
	const commands = text.actions?.map((action) => action.command);
	expect(commands).toContain('/eval save [name]');
	expect(commands).toContain('/eval recommend [case]');
	expect(commands).toContain('/eval help');
	expect(text.sections[1].text).toContain('Which model should I try');
	expect(JSON.stringify(text)).not.toContain('--turn');
	expect(reads).toBe(0);
});

test('/eval recommend filters only project results, not workspace history', async () => {
	const services = {
		eval_advice: async (name?: string) => name ?? project,
		model_history: () => history,
	};

	expect((await ask('recommend', services)).sections).toEqual([
		{ text: project },
		{ text: history },
	]);
	expect(
		(await ask('recommend fix-login', services)).sections,
	).toEqual([{ text: 'fix-login' }, { text: history }]);
});

test('unknown commands and invalid case names show usage', async () => {
	for (const args of [
		'list',
		'save two words',
		'recommend two words',
		'recommend ../other',
	]) {
		const text = await ask(args, {});
		expect(text.actions?.[0].command).toBe('/eval save [name]');
		expect(text.actions?.map((a) => a.command)).toContain(
			'/eval recommend [case]',
		);
	}
});

test('advice uses the supplied case format and never accepts replay options', async () => {
	const reads: string[] = [];

	const tool = workflow_advice({
		case_name_pattern,
		async eval_advice(name) {
			reads.push(name ?? 'latest');

			return project;
		},
		model_history: () => history,
	});

	expect(await tool.run({ case_name: 'a' }, signal)).toEqual({
		text: `${project}\n\n${history}`,
	});

	expect((await tool.run({ case_name: '' }, signal)).text).toContain(
		project,
	);
	expect(reads).toEqual(['a', 'latest']);
});

test('cancelled advice does not start a read or return a stale result', async () => {
	const controller = new AbortController();
	const eval_advice = vi.fn(async () => {
		controller.abort();
		return project;
	});
	const tool = workflow_advice({ case_name_pattern, eval_advice });
	await expect(tool.run({}, AbortSignal.abort())).rejects.toThrow();
	expect(eval_advice).not.toHaveBeenCalled();
	await expect(tool.run({}, controller.signal)).rejects.toThrow();
	expect(eval_advice).toHaveBeenCalledOnce();
});

test('an unavailable source does not hide the other evidence', async () => {
	const text = await ask('recommend', {
		async eval_advice() {
			throw new Error('unreadable file');
		},
		model_history: () => history,
	});

	expect(text.sections[0].text).toContain('unreadable file');
	expect(text.sections[1].text).toBe(history);
	expect(
		await ask('recommend', {
			eval_advice: async () => project,
		}),
	).toMatchObject({
		sections: [
			{ text: project },
			{ text: 'Workspace history unavailable.' },
		],
	});
});
