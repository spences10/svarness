import { expect, test } from 'vite-plus/test';
import { Feedback } from './feedback.svelte.ts';

test('working labels the work and clears the label after', async () => {
	const feedback = new Feedback();
	let during = '';
	await feedback.working('Running command', async () => {
		during = feedback.busy;
	});
	expect(during).toBe('Running command');
	expect(feedback.busy).toBe('');
});

test('a failure is reported and the label cleared', async () => {
	const feedback = new Feedback();
	let heard = false;

	await feedback.working(
		'Rewinding',
		async () => {
			throw new Error('no storage');
		},
		() => (heard = true),
	);
	expect(feedback.error).toBe('no storage');
	expect(feedback.busy).toBe('');
	expect(heard).toBe(true);
});

test('non-errors are reported as text', () => {
	const feedback = new Feedback();
	feedback.fail('plain');
	expect(feedback.error).toBe('plain');
	feedback.fail(0);
	expect(feedback.error).toBe('0');
	feedback.clear();
	expect(feedback.error).toBe('');
	expect(feedback.notice).toBe('');
});

test('a panel closing reports its message or failure', () => {
	const feedback = new Feedback();
	feedback.closed('saved');
	expect(feedback.notice).toBe('saved');
	feedback.closed('broke', true);
	expect(feedback.error).toBe('broke');
	feedback.closed();
	expect(feedback.notice).toBe('saved');
});

test('attempt reports a throw and lets the caller go on', () => {
	const feedback = new Feedback();
	feedback.attempt(() => {
		throw new Error('bad theme');
	});
	expect(feedback.error).toBe('bad theme');
});
