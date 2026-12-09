// What the model is told when read or list fails. Only the failures below
// become a ToolFailure; any other error stays hidden (run_tool).
import { ToolFailure } from '@svarness/core';
import { missing_error } from './file-checks.ts';

// An error carrying only an errno-style code; the text never leaves here.
export const coded = (code: string) =>
	Object.assign(new Error(code), { code });

// A path the guardrails refuse. The model's wording is made in
// model_failure; a write reports this text to the user.
export class Denied extends Error {
	constructor() {
		super('Path is on the secrets denylist.');
	}
}

export class TooLarge extends Error {
	readonly limit: number;

	constructor(limit: number) {
		super(`Size limit is ${limit} bytes; select a smaller file.`);
		this.limit = limit;
	}
}

// Node filesystem errors include absolute host paths; do not return those to the VM/model.
// The code stays so that read and list can say what went wrong.
export function fs_error<E>(error: E) {
	return error instanceof Error && 'code' in error
		? Object.assign(new Error(missing_error), { code: error.code })
		: error;
}

const shown = (path: string) =>
	path.length > 200 ? path.slice(0, 200) + '...' : path;

// The failure to show the model for a read or list of `given`, the path as
// the model wrote it (never expanded). Anything else is returned as it is,
// for run_tool to hide.
function model_failure(
	error: Error,
	given: string,
	verb: 'read' | 'list',
	forms: string,
) {
	if (error instanceof ToolFailure) return error;
	const path = shown(given);

	if (error instanceof Denied)
		return new ToolFailure(
			`Cannot ${verb} ${path}: it is not readable by policy. Do not retry it or look for a way around; use another path or ask the user.`,
		);

	const code =
		error instanceof Error && 'code' in error
			? error.code
			: undefined;

	if (code === 'ENOENT' || (code === 'ENOTDIR' && verb === 'read'))
		return new ToolFailure(
			`Not found: ${path}. Paths are ${forms}. Use list on the parent folder to check the name.`,
		);

	if (code === 'EISDIR')
		return new ToolFailure(
			`${path} is a directory, not a file. Use list to see its entries.`,
		);

	if (code === 'ENOTDIR')
		return new ToolFailure(
			`${path} is not a directory. Use read if it is a file.`,
		);

	if (code === 'EACCES' || code === 'EPERM')
		return new ToolFailure(
			`Cannot ${verb} ${path}: the operating system refused permission.`,
		);

	if (error instanceof TooLarge)
		return new ToolFailure(
			`${path} is larger than the ${error.limit} byte read limit, and read has no offset or limit. Use run_command to see part of it, for example head -c 100000 or sed -n '1,200p'.`,
		);

	return error;
}

// How the model may write a path, for the not-found message.
export const local_path_forms =
	'relative to the workspace root (. is the root), absolute, or start with ~/';

// Run a read or list of `given`; its failures reach the model as messages.
export async function for_model<T>(
	verb: 'read' | 'list',
	given: string,
	signal: AbortSignal,
	run: () => Promise<T>,
	forms = local_path_forms,
) {
	try {
		return await run();
	} catch (error) {
		signal.throwIfAborted();

		if (!(error instanceof Error)) throw error;
		throw model_failure(error, given, verb, forms);
	}
}
