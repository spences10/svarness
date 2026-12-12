// Desktop integration: URLs and clipboard. argv only, never a shell.
import { execFile, spawn } from 'node:child_process';
import which from 'which';

function first_available(candidates: string[][]) {
	return candidates.find(([bin]) =>
		which.sync(bin!, { nothrow: true }),
	);
}

function run_desktop_tool(argv: string[], input?: string) {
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

export async function open_url(url: string): Promise<boolean> {
	if (!/^https?:\/\//.test(url)) return false;

	let opener: string[] | undefined;

	if (process.platform === 'darwin') opener = ['open'];
	else if (process.platform !== 'win32')
		opener = first_available([['xdg-open'], ['gio', 'open']]);

	return opener ? run_desktop_tool([...opener, url]) : false;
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

	return copier ? run_desktop_tool(copier, text) : false;
}

// Read just text, preserving any trailing newline the user copied.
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
