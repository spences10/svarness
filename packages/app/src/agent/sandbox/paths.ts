import type { SandboxRemote } from '@svarness/domain/extension-sandbox';
import { file_locator, resolve_path } from '@svarness/local';
import { is_home_path } from '@svarness/rules';

export type SandboxPaths = ReturnType<typeof sandbox_paths>;

export function sandbox_paths(sandbox: SandboxRemote) {
	const { root } = sandbox;

	async function locate(path: string, signal: AbortSignal) {
		const home = is_home_path(path)
			? await sandbox.file_script('printf %s "$HOME"', [], signal)
			: root;

		return resolve_path(path, root, home);
	}

	const file_path = file_locator(root, locate);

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
