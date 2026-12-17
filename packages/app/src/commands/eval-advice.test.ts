import { expect, test } from 'vite-plus/test';
import type { AdviceServices } from './eval-advice.ts';
import { eval_command } from './eval-command.ts';

const project = 'Project evals · latest comparison';
const history = 'Workspace history: tasks may differ.';

function ask(args: string, services: AdviceServices) {
	const unexpected = () => {
		throw new Error(
			'Advice does not need access to turns or case writes.',
		);
	};

	return eval_command(args, {
		...services,
		turns: unexpected,
		save: unexpected,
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

	expect(text).toStartWith(project);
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
		expect(text).toStartWith('/eval save [name]');
		expect(text).toContain('/eval recommend [case]');
	}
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
