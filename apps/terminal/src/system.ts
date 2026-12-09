// Desktop integration: open a URL and copy text. argv only, never a shell.
import { spawn } from 'node:child_process';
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

export async function open_url(url: string): Promise<boolean> {
	if (!/^https?:\/\//.test(url)) return false;

	let opener: string[] | undefined;

	if (process.platform === 'darwin') opener = ['open'];
	else if (process.platform !== 'win32')
		opener = first_available([['xdg-open'], ['gio', 'open']]);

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
