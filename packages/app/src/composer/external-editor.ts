import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

/** The command comes from the user's editor setting. Neither the draft nor the file name is shell source. */
export async function external_edit(
	text: string,
	terminal: { suspend(): Promise<void>; resume(): Promise<void> },
	command = process.env.VISUAL ||
		process.env.EDITOR ||
		(process.platform === 'win32' ? 'notepad' : 'vi'),
) {
	const dir = await mkdtemp(join(tmpdir(), 'svarness-'));
	const path = join(dir, 'prompt.md');

	try {
		await writeFile(path, text, { mode: 0o600 });
		await terminal.suspend();

		try {
			const child =
				process.platform === 'win32'
					? spawn(
							process.env.ComSpec || 'cmd.exe',
							['/d', '/s', '/c', `"${command} "%SVARNESS_DRAFT%""`],
							{
								stdio: 'inherit',
								windowsVerbatimArguments: true,
								env: { ...process.env, SVARNESS_DRAFT: path },
							},
						)
					: spawn(
							'/bin/sh',
							['-c', `exec ${command} "$1"`, 'editor', path],
							{ stdio: 'inherit' },
						);

			await new Promise<void>((resolve, reject) => {
				child.once('error', reject);
				child.once('close', (code, signal) => {
					if (code === 0) resolve();
					else
						reject(
							new Error(
								`Editor exited with ${signal ?? code}. Draft unchanged.`,
							),
						);
				});
			});

			return (await readFile(path, 'utf8')).replaceAll('\r\n', '\n');
		} finally {
			await terminal.resume();
		}
	} finally {
		await rm(dir, { recursive: true, force: true });
	}
}
