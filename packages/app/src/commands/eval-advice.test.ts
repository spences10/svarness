import { Conversation } from '@svarness/core';
import { expect, test } from 'vite-plus/test';
import type { AdviceServices, AppServices } from '../services.ts';
import { Settings } from '../settings/settings.svelte.ts';
import { run_command } from './run.ts';

const chat = new Conversation({ model: { async reply() {} } });
const project = 'Project evals · latest comparison';
const history = 'Workspace history: tasks may differ.';

async function ask(text: string, services: AdviceServices) {
	// SAFETY: the read-only eval commands need only these two services.
	const result = await run_command(
		text,
		chat,
		new Settings(),
		services as AppServices,
	);

	return result.kind === 'message' ? result.text : '';
}

test('/eval shows the latest comparison and next steps without querying sessions', async () => {
	let reads = 0;

	const text = await ask('/eval', {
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

	expect(await ask('/eval recommend', services)).toBe(
		`${project}\n\n${history}`,
	);
	expect(await ask('/eval recommend fix-login', services)).toBe(
		`fix-login\n\n${history}`,
	);
	expect(await ask('/eval recommend two words', services)).toContain(
		'/eval recommend [case]',
	);
});

test('an unavailable source does not hide the other evidence', async () => {
	const text = await ask('/eval recommend', {
		async eval_advice() {
			throw new Error('unreadable file');
		},
		model_history: () => history,
	});

	expect(text).toContain('unreadable file');
	expect(text).toContain(history);
	expect(
		await ask('/eval recommend', {
			eval_advice: async () => project,
		}),
	).toBe(`${project}\n\nWorkspace history unavailable.`);
});
