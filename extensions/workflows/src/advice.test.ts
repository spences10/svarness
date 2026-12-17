import type {
	ExtensionJsonObject,
	ExtensionWorkflowAdvice,
	ExtensionWorkflowProvider,
} from 'svarness';
import { expect, test } from 'vite-plus/test';
import register_workflows from './extension.ts';

let provider!: ExtensionWorkflowProvider;

register_workflows({
	register_workflows(value) {
		provider = value;
	},
});

const case_name_pattern = '^[a-z-]+$';
const project = 'Project evals · latest comparison';
const history = 'Workspace history: tasks may differ.';

function ask(args: string, services: ExtensionWorkflowAdvice) {
	const unexpected = () => {
		throw new Error('Advice does not need access to turns.');
	};

	return provider.command(args, {
		case_name_pattern,
		...services,
		turns: unexpected,
	});
}

test('/eval shows the latest comparison and next steps without querying sessions', async () => {
	let reads = 0;

	const text = await ask('', {
		eval_advice: async () => project,
		model_history() {
			reads++;

			return history;
		},
	});

	expect(text.startsWith(project)).toBe(true);
	expect(text).toContain('/eval save [name]');
	expect(text).toContain('/eval recommend [case]');
	expect(text).toContain('/eval help');
	expect(text).toContain('Which model should I try');
	expect(text).not.toContain('--turn');
	expect(reads).toBe(0);
});

test('/eval recommend filters only project results, not workspace history', async () => {
	const services = {
		eval_advice: async (name?: string) => name ?? project,
		model_history: () => history,
	};

	expect(await ask('recommend', services)).toBe(
		`${project}\n\n${history}`,
	);
	expect(await ask('recommend fix-login', services)).toBe(
		`fix-login\n\n${history}`,
	);
});

test('unknown commands and invalid case names show usage', async () => {
	for (const args of [
		'list',
		'save two words',
		'recommend two words',
		'recommend ../other',
	]) {
		const text = await ask(args, {});
		expect(text.startsWith('/eval save [name]')).toBe(true);
		expect(text).toContain('/eval recommend [case]');
	}
});

test('advice uses the supplied case format and never accepts replay options', async () => {
	const reads: string[] = [];

	const tool = provider.advice({
		case_name_pattern,
		async eval_advice(name) {
			reads.push(name ?? 'latest');

			return project;
		},
		model_history: () => history,
	});

	const signal = new AbortController().signal;
	expect(await tool.run({ case_name: 'a' }, signal)).toEqual({
		text: `${project}\n\n${history}`,
	});

	const invalid: ExtensionJsonObject[] = [
		{ case_name: '123' },
		{ action: 'run' },
	];

	for (const args of invalid)
		expect((await tool.run(args, signal)).is_error).toBe(true);
	expect(reads).toEqual(['a']);
});

test('an unavailable source does not hide the other evidence', async () => {
	const text = await ask('recommend', {
		async eval_advice() {
			throw new Error('unreadable file');
		},
		model_history: () => history,
	});

	expect(text).toContain('unreadable file');
	expect(text).toContain(history);
	expect(
		await ask('recommend', {
			eval_advice: async () => project,
		}),
	).toBe(`${project}\n\nWorkspace history unavailable.`);
});
