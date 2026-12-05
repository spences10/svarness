import { expect, test } from 'bun:test';
import { createHarness } from '@sth/core';
import { local_workspace } from '@sth/local';
import { parse_launch } from '../src/args';
import { create_demo } from '../src/demo';

test('no arguments opens the offline demo; live mode requires an explicit check', () => {
	expect(parse_launch([], '/project')).toEqual({ kind: 'demo' });
	expect(() => parse_launch(['a.ts'], '/project')).toThrow('Usage');
	expect(parse_launch(['--workspace', 'repo', 'a b.ts', '--', 'bun', 'test', 'a b.test.ts'], '/project'))
		.toEqual({ kind: 'live', cwd: '/project/repo', path: 'a b.ts', command: ['bun', 'test', 'a b.test.ts'] });
});

test('demo checks the file on disk, without credentials or a model request', async () => {
	const demo = await create_demo();
	try {
		const workspace = await local_workspace(demo.cwd, demo.path, demo.command);
		const harness = createHarness(demo.model, workspace);
		await harness.start(demo.path, 'greet Ada');
		expect(harness.getState().phase).toBe('review');
		await harness.approve();
		expect(harness.getState()).toMatchObject({ phase: 'checked', result: { exitCode: 0 } });
	} finally { await demo.cleanup(); }
});
