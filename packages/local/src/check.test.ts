import { expect, onTestFinished, test, vi } from 'vite-plus/test';
import { run_check } from './check.ts';

const cwd = process.cwd();

test('concurrent checks override the process environment independently', async () => {
	vi.stubEnv('CHECK_VALUE', 'from process');
	onTestFinished(() => {
		vi.unstubAllEnvs();
	});
	const argv = ['sh', '-c', 'sleep 0.2; printf %s "$CHECK_VALUE"'];
	const values = ['one', 'two', 'three'];

	const results = await Promise.all(
		values.map((value) =>
			run_check(cwd, argv, undefined, { CHECK_VALUE: value }),
		),
	);

	expect(results.map((result) => result.output)).toEqual(values);
	expect(process.env.CHECK_VALUE).toBe('from process');
	expect((await run_check(cwd, argv)).output).toBe('from process');
});

test('a terminated check keeps its signal in the clipped output tail', async () => {
	const result = await run_check(cwd, [
		'sh',
		'-c',
		"printf '%040000d' 0 >&2; kill -TERM $$",
	]);

	const notice = '\nTerminated by SIGTERM.';
	expect(result.exitCode).toBeNull();
	expect(result.output).toBe(
		'[earlier output omitted]\n' + notice.padStart(32_768, '0'),
	);
});

test('a running check reports cancellation as termination, not a spawn error', async () => {
	const controller = new AbortController();

	const pending = run_check(cwd, ['sleep', '30'], controller.signal);

	controller.abort();
	await expect(pending).resolves.toMatchObject({
		exitCode: null,
		output: '\nTerminated by SIGKILL.',
	});
});
