// The model's file tools on a sandbox: the same `WorkspaceTools` and
// `WorkspaceWriter` a Conversation takes for the user's machine
// (packages/local/src/workspace-tools.ts), with the same limits, result
// text and compare-and-swap writes. The file scripts reach the sandbox's
// root only (files.ts), so a path outside it is refused.
import type { WorkspaceTools } from '@svarness/domain';
import {
	bounded_output,
	coded,
	for_model,
	invalid_path_chars,
	list_entries,
	list_inspected,
	read_bytes,
	run_codemode,
	run_view_script,
	TooLarge,
} from '@svarness/local';
import { list_script, run_script, ScriptFailure } from './files.ts';
import {
	sandbox_paths,
	utf8_text,
	type SandboxPaths,
} from './paths.ts';
import type { Sandbox } from './types.ts';
import { create_sandbox_writer } from './writer.ts';

// A folder's visible entries, as the local list tool counts them.
async function list_folder(
	sandbox: Sandbox,
	paths: SandboxPaths,
	path: string,
	signal: AbortSignal,
) {
	const { root } = sandbox;

	const output = await run_script(
		sandbox,
		list_script,
		[root, paths.locate(path)],
		signal,
	);

	const lines = output.split('\n').filter(Boolean).slice(1);
	const entries: string[] = [];
	let omitted = lines.length > list_inspected;

	for (const line of lines.slice(0, list_inspected)) {
		const name = line.slice(1);

		if (line[0] === 'o' || invalid_path_chars(name)) continue;

		if (entries.length === list_entries) {
			omitted = true;
			break;
		}

		entries.push(name + (line[0] === 'd' ? '/' : ''));
	}

	entries.sort();

	if (omitted) entries.push('[listing truncated]');

	return bounded_output(entries.join('\n') || '(no visible entries)');
}

// A sandbox takes paths inside its root only.
const sandbox_path_forms =
	'relative to the workspace root (. is the root)';

// What a script's exit code means to read and list: the codes the local
// tools report, so the model sees the same message (for_model).
async function coded_failure<T>(run: () => Promise<T>) {
	try {
		return await run();
	} catch (error) {
		if (!(error instanceof ScriptFailure)) throw error;

		if (error.exit_code === 3) throw coded('ENOENT');

		if (error.exit_code === 7) throw coded('EISDIR');

		if (error.exit_code === 6) throw new TooLarge(read_bytes);

		throw error;
	}
}

export function create_sandbox_tools(sandbox: Sandbox) {
	const paths = sandbox_paths(sandbox.root);

	const files: Pick<WorkspaceTools, 'read' | 'list'> = {
		read: (path, signal) =>
			for_model(
				'read',
				path,
				signal,
				() =>
					coded_failure(async () => {
						const file = await sandbox.read_file(
							paths.locate(path),
							read_bytes,
							signal,
						);

						return utf8_text(file.content);
					}),
				sandbox_path_forms,
			),
		list: (path, signal) =>
			for_model(
				'list',
				path,
				signal,
				() =>
					coded_failure(() =>
						list_folder(sandbox, paths, path, signal).catch(
							(error) => {
								throw error instanceof ScriptFailure &&
									error.exit_code === 5
									? coded('ENOTDIR')
									: error;
							},
						),
					),
				sandbox_path_forms,
			),
	};

	return {
		...files,
		writer: create_sandbox_writer(sandbox, paths),
		codemode: run_codemode.bind(undefined, files),
		// Same limits as codemode; resolves to the script's JSON value.
		view_script: (code: string, signal: AbortSignal) =>
			run_view_script(files, code, signal),
	};
}
