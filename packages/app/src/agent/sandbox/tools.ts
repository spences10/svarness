import type { SandboxRemote } from '@svarness/domain/extension-sandbox';
import {
	image_header_bytes,
	type WorkspaceTools,
} from '@svarness/domain';
import {
	coded,
	for_model,
	image_from_bytes,
	list_page,
	read_page,
	run_codemode,
	run_view_script,
	utf8_text,
} from '@svarness/local';
import { list_script } from './files.ts';
import { sandbox_paths } from './paths.ts';
import { create_sandbox_writer } from './writer.ts';

export function create_sandbox_tools(sandbox: SandboxRemote) {
	const paths = sandbox_paths(sandbox);

	function access<T>(
		verb: 'read' | 'list',
		path: string,
		signal: AbortSignal,
		run: (absolute: string) => Promise<T>,
	) {
		return for_model(verb, path, signal, async () => {
			try {
				return await run(await paths.locate(path, signal));
			} catch (error) {
				if (!(error instanceof Error && 'exit_code' in error))
					throw error;

				if (error.exit_code === 3) throw coded('ENOENT');

				if (error.exit_code === 7) throw coded('EISDIR');

				if (verb === 'list' && error.exit_code === 5)
					throw coded('ENOTDIR');

				throw error;
			}
		});
	}

	const files: Required<
		Pick<WorkspaceTools, 'read' | 'read_text' | 'read_image' | 'list'>
	> = {
		read: (path, signal, options) =>
			access('read', path, signal, async (file) =>
				read_page(
					[await paths.content(file, signal)],
					signal,
					options,
				),
			),
		read_text: (path, signal) =>
			access('read', path, signal, async (file) =>
				utf8_text(await paths.content(file, signal)),
			),
		read_image: (path, signal, detect) =>
			access('read', path, signal, async (file) => {
				const header = await sandbox.file_script(
					'[ -f "$1" ] || exit 0; head -c "$2" < "$1" | base64',
					[file, String(image_header_bytes)],
					signal,
				);

				if (detect(Buffer.from(header, 'base64')))
					return image_from_bytes(
						await paths.content(file, signal),
						detect,
					);
			}),
		list: (path, signal, options) =>
			access('list', path, signal, async (directory) => {
				const output = await sandbox.file_script(
					list_script,
					[directory],
					signal,
				);

				return list_page(
					output.split('\0').filter(Boolean),
					options?.limit,
				);
			}),
	};

	return {
		...files,
		writer: create_sandbox_writer(sandbox, paths),
		codemode: run_codemode.bind(undefined, files),
		view_script: (code: string, signal: AbortSignal) =>
			run_view_script(files, code, signal),
	};
}
