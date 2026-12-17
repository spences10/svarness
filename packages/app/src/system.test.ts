import { spawn } from 'node:child_process';
import { expect, test, vi } from 'vite-plus/test';
import { open_url } from './system.ts';

vi.mock('which', () => ({ default: { sync: () => 'opener' } }));

vi.mock('node:child_process', () => ({
	spawn: vi.fn(() => ({
		once(event: string, listener: () => void) {
			if (event === 'spawn') listener();
		},
		unref: vi.fn(),
	})),
}));

test('files, active content and non-URLs never start an opener', async () => {
	vi.mocked(spawn).mockClear();

	for (const url of [
		'file:///example.sh',
		'./example.sh',
		'JaVaScRiPt:alert(1)',
		'vbscript:msgbox(1)',
		'data:text/html,<script>alert(1)</script>',
		'--help',
		'http://',
		'https://example.org/\x1b',
	])
		expect(await open_url(url)).toBe(false);
	expect(spawn).not.toHaveBeenCalled();
});

test('open_url hands the whole URL to the OS as one argument without a shell', async () => {
	for (const url of [
		'http://example.org',
		'https://example.org/?a=1&b=$(echo)',
		'mailto:dev@example.org?subject=Hi&body=Test',
		'vscode://file/tmp/a.ts:13',
	]) {
		expect(await open_url(url)).toBe(true);
		expect(spawn).toHaveBeenLastCalledWith(
			expect.any(String),
			process.platform === 'win32'
				? ['url.dll,FileProtocolHandler', url]
				: [url],
			expect.not.objectContaining({ shell: true }),
		);
	}
});
