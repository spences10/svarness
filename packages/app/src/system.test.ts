import { spawn } from 'node:child_process';
import { expect, test, vi } from 'vite-plus/test';
import { open_url } from './system.ts';

vi.mock('which', () => ({ default: { sync: () => 'opener' } }));

vi.mock('node:child_process', () => ({
	spawn: vi.fn(() => ({ once: vi.fn(), unref: vi.fn() })),
}));

test('open_url rejects non-web links before starting an opener', async () => {
	vi.mocked(spawn).mockClear();

	for (const url of [
		'file:///example.txt',
		'javascript:alert(1)',
		'xhttps://example.org',
	])
		expect(await open_url(url)).toBe(false);
	expect(spawn).not.toHaveBeenCalled();
});

test.skipIf(process.platform === 'win32')(
	'open_url passes web links to the opener',
	async () => {
		for (const url of ['http://example.org', 'https://example.org']) {
			expect(await open_url(url)).toBe(true);
			expect(spawn).toHaveBeenLastCalledWith(
				expect.any(String),
				[url],
				expect.anything(),
			);
		}
	},
);
