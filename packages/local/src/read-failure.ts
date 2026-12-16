import { ToolFailure } from '@svarness/core';
import { missing_error } from './file-checks.ts';

export const coded = (code: string) =>
	Object.assign(new Error(code), { code });

export class TooLarge extends Error {
	readonly limit: number;

	constructor(limit: number) {
		super(`Size limit is ${limit} bytes; select a smaller file.`);
		this.limit = limit;
	}
}

export function fs_error<E>(error: E) {
	return error instanceof Error && 'code' in error
		? Object.assign(new Error(missing_error), { code: error.code })
		: error;
}

const shown = (path: string) =>
	path.length > 200 ? path.slice(0, 200) + '...' : path;

function model_failure(
	error: Error,
	given: string,
	verb: 'read' | 'list',
	forms: string,
) {
	if (error instanceof ToolFailure) return error;
	const path = shown(given);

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

export const local_path_forms =
	'relative to the workspace root (. is the root), absolute, or start with ~/';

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
