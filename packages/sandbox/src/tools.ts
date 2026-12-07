// The model's file tools on a sandbox: the same `WorkspaceTools` and
// `WorkspaceWriter` a Conversation takes for the user's machine
// (packages/local/src/workspace-tools.ts), with the same limits, result
// text and compare-and-swap writes. Paths outside the sandbox's root are
// refused, and the secrets denylist still applies. Nothing here asks
// for review: the sandbox is the boundary, and the agent's work is
// reviewed once, as a branch (hand-back.ts).
import type { SecretMask, WorkspaceTools } from '@svarness/core';
import {
	bounded_output,
	default_guardrails,
	invalid_path_chars,
	list_entries,
	list_inspected,
	read_bytes,
	run_codemode,
	run_view_script,
	type Guardrails,
} from '@svarness/local';
import { posix } from 'node:path';
import { list_script, run_script } from './files';
import { sandbox_paths, utf8_text, type SandboxPaths } from './paths';
import type { Sandbox } from './types';
import { create_sandbox_writer } from './writer';

export type SandboxToolsOptions = {
	// The policy, read on every call. Defaults to the shipped one.
	guardrails?: () => Guardrails;
	// The mask for every tool result the model reads (WorkspaceTools.mask).
	mask?: () => SecretMask | undefined;
};

// A folder's visible entries, as the local list tool counts them.
async function list_folder(
	sandbox: Sandbox,
	paths: SandboxPaths,
	policy: () => Guardrails,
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

	const [dir = root, ...lines] = output.split('\n').filter(Boolean);

	paths.allowed(dir);
	const entries: string[] = [];
	let omitted = lines.length > list_inspected;

	for (const line of lines.slice(0, list_inspected)) {
		const name = line.slice(1);

		if (
			line[0] === 'o' ||
			invalid_path_chars(name) ||
			policy().denied(posix.join(dir, name), root)
		)
			continue;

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

export function create_sandbox_tools(
	sandbox: Sandbox,
	options: SandboxToolsOptions = {},
) {
	const policy = options.guardrails ?? default_guardrails;
	const paths = sandbox_paths(sandbox.root, policy);

	const files: Pick<WorkspaceTools, 'read' | 'list'> = {
		async read(path, signal) {
			const file = await sandbox.read_file(
				paths.locate(path),
				read_bytes,
				signal,
			);

			paths.allowed(file.path);

			return utf8_text(file.content);
		},
		list: (path, signal) =>
			list_folder(sandbox, paths, policy, path, signal),
	};

	return {
		...files,
		...(options.mask && { mask: options.mask }),
		writer: create_sandbox_writer(sandbox, paths),
		codemode: (code: string, signal: AbortSignal) =>
			run_codemode(files, code, signal),
		// Same limits as codemode; resolves to the script's JSON value.
		view_script: (code: string, signal: AbortSignal) =>
			run_view_script(files, code, signal),
	};
}
