// The edit_file / write_file flow: resolve the path, record the change in
// the reply and write it. Undo lives here too.
import type {
	ChangeRequest,
	ChatMessage,
	FileChange,
	ToolOutcome,
	WorkspaceWriter,
} from './contracts.ts';
import { write_text_error } from './file-text.ts';
import { change_marker } from './markers.ts';
import { failed_tool } from './tool-failure.ts';

// A settings control builds its proposal from the same snapshot the writer checks.
type FileRequest =
	| ChangeRequest
	| { path: string; update(before: string | null): string };

// The file text after the request, or why it cannot apply.
function new_text(
	request: FileRequest,
	before: string | null,
	path: string,
): { after: string } | ToolOutcome {
	if ('update' in request) return { after: request.update(before) };

	if ('contents' in request) return { after: request.contents };

	if (before === null)
		return failed_tool(
			`${path} does not exist. Use write_file to create it.`,
		);

	const count = request.old_text
		? before.split(request.old_text).length - 1
		: 0;

	if (count !== 1)
		return failed_tool(
			count
				? `old_text matches ${count} places in ${path}; include more surrounding text.`
				: `old_text was not found in ${path}. Read the file and copy the text exactly.`,
		);

	return {
		after: before.replace(request.old_text, () => request.new_text),
	};
}

export async function run_change({
	writer,
	reply,
	request,
	signal,
}: {
	writer: WorkspaceWriter;
	reply: ChatMessage;
	request: FileRequest;
	signal: AbortSignal;
}): Promise<ToolOutcome> {
	let path = request.path;
	let before: string | null;

	try {
		({ path } = await writer.resolve(path, signal));
		before = await writer.snapshot(path, signal);
	} catch (error) {
		signal.throwIfAborted();

		return failed_tool(
			`Cannot change ${path}: ${error instanceof Error ? error.message : String(error)}`,
		);
	}

	signal.throwIfAborted();
	const proposed = new_text(request, before, path);

	if ('is_error' in proposed) return proposed;
	const { after } = proposed;

	if (after === before)
		return failed_tool(
			`No change: ${path} already has that content.`,
		);

	// An edit can fit on its own but make the complete file too large.
	const problem = write_text_error(after);

	if (problem)
		return failed_tool(`Cannot change ${path}: ${problem}`);

	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.changes ??= [];
	reply.changes.push({ path, before, after, status: 'applying' });
	const change = reply.changes.at(-1)!;
	reply.text += change_marker(reply.changes.length - 1);

	try {
		change.status = await writer.write(path, before, after, signal);
	} catch (error) {
		change.status = 'failed';
		change.error =
			error instanceof Error ? error.message : String(error);

		return failed_tool(`Writing ${path} failed: ${change.error}`);
	} finally {
		signal.throwIfAborted();
	}

	if (change.status === 'stale')
		return failed_tool(
			`${path} changed on disk before the write. Nothing was written; read it again.`,
		);

	return {
		text: before === null ? `Created ${path}.` : `Updated ${path}.`,
		is_error: false,
	};
}

// Puts a change back. A file that changed since is skipped, not overwritten.
export async function revert_change(
	writer: WorkspaceWriter,
	change: FileChange,
	signal: AbortSignal,
): Promise<'reverted' | 'stale' | 'failed'> {
	// Without the saved text there is nothing safe to put back.
	if (change.omitted) return 'failed';

	try {
		const outcome =
			change.before === null
				? await writer.remove(change.path, change.after, signal)
				: await writer.write(
						change.path,
						change.after,
						change.before,
						signal,
					);

		if (outcome === 'stale') return 'stale';
		change.status = 'reverted';

		return 'reverted';
	} catch {
		return 'failed';
	}
}

export type RevertSummary = {
	reverted: number;
	// Paths whose file changed since; left as they are.
	stale: string[];
	failed: string[];
};

// Puts the changes back, newest first, so each file passes back through the
// states it was in.
export async function revert_all(
	writer: WorkspaceWriter,
	changes: readonly FileChange[],
	signal: AbortSignal,
): Promise<RevertSummary> {
	const summary: RevertSummary = {
		reverted: 0,
		stale: [],
		failed: [],
	};

	for (const change of [...changes].reverse()) {
		const outcome = await revert_change(writer, change, signal);

		if (outcome === 'reverted') summary.reverted++;
		else summary[outcome].push(change.path);
	}

	return summary;
}
