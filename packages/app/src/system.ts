import { has_control } from '@svarness/local';
import { has_scheme } from '@svarness/presentation';
import { execFile, spawn } from 'node:child_process';
import { parse } from 'node:path';
import which from 'which';

function first_available(candidates: string[][]) {
	return candidates.find(([bin]) =>
		which.sync(bin!, { nothrow: true }),
	);
}

function run(argv: string[], input?: string) {
	return new Promise<boolean>((resolve) => {
		const child = spawn(argv[0]!, argv.slice(1), {
			stdio: [
				input === undefined ? 'ignore' : 'pipe',
				'ignore',
				'ignore',
			],
			detached: input === undefined,
		});

		child.once('error', () => resolve(false));

		if (input === undefined) {
			child.unref();
			resolve(true);
		} else {
			child.once('close', (code) => resolve(code === 0));
			child.stdin!.end(input);
		}
	});
}

export function can_open_url(target: string) {
	// Drive paths can parse as URLs on Windows. Files are for preview only.
	if (
		!has_scheme(target) ||
		has_control(target) ||
		parse(target).root
	)
		return false;

	const url = URL.parse(target);

	return (
		url !== null &&
		url.protocol !== 'file:' &&
		!/^(?:javascript|vbscript|data):$/.test(url.protocol)
	);
}

export async function open_url(url: string): Promise<boolean> {
	if (!can_open_url(url)) return false;

	let opener: string[] | undefined;

	if (process.platform === 'darwin') opener = ['open'];
	else if (process.platform === 'win32')
		opener = ['rundll32', 'url.dll,FileProtocolHandler'];
	else opener = first_available([['xdg-open'], ['gio', 'open']]);

	return opener ? run([...opener, url]) : false;
}

export async function copy_text(text: string): Promise<boolean> {
	const copier =
		process.platform === 'darwin'
			? ['pbcopy']
			: first_available([
					...(process.env.WAYLAND_DISPLAY ? [['wl-copy']] : []),
					['xclip', '-selection', 'clipboard'],
					['xsel', '--clipboard', '--input'],
				]);

	return copier ? run(copier, text) : false;
}

export async function read_clipboard(): Promise<string | undefined> {
	const reader =
		process.platform === 'darwin'
			? ['pbpaste']
			: first_available([
					...(process.env.WAYLAND_DISPLAY
						? [['wl-paste', '--no-newline', '--type', 'text']]
						: []),
					['xclip', '-selection', 'clipboard', '-out'],
					['xsel', '--clipboard', '--output'],
				]);

	if (!reader) return;

	return new Promise((resolve) => {
		execFile(
			reader[0]!,
			reader.slice(1),
			{ timeout: 3000 },
			(error, text) => {
				resolve(error ? undefined : text);
			},
		);
	});
}
