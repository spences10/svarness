import { file_error, resolve_path } from '@svarness/local';
import { run_script } from './files.ts';
import type { Sandbox } from './types.ts';

export type SandboxPaths = ReturnType<typeof sandbox_paths>;

export function sandbox_paths(sandbox: Sandbox) {
	const { root } = sandbox;

	async function locate(path: string, signal: AbortSignal) {
		const home =
			path === '~' || path.startsWith('~/')
				? await run_script(sandbox, 'printf %s "$HOME"', [], signal)
				: root;

		return resolve_path(path, root, home);
	}

	async function file_path(path: string, signal: AbortSignal) {
		const last = path.split('/').at(-1);

		if (!last || last === '.' || last === '..')
			throw new Error(file_error);
		const file = await locate(path, signal);

		if (file === root || file === '/') throw new Error(file_error);

		return file;
	}

	async function content(file: string, signal: AbortSignal) {
		const result = await sandbox.read_file(
			file,
			Number.MAX_SAFE_INTEGER,
			signal,
		);

		return result.content;
	}

	return { root, locate, file_path, content };
}
