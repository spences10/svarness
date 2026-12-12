// The edit_file / write_file flow: resolve the path, record the change in
// the reply and write it. Undo lives here too.
import type {
	ChangeRequest,
	ChatMessage,
	FileChange,
	WorkspaceWriter,
} from './contracts.ts';
import { write_text_error } from './file-text.ts';
import { change_marker } from './markers.ts';

// A settings control builds its proposal from the same snapshot the writer checks.
type FileRequest =
	| ChangeRequest
	| { path: string; update(before: string | null): string };

// The file text after the request, or why it cannot apply.
function new_text(
	request: FileRequest,
	before: string | null,
	path: string,
): { text: string; error?: undefined } | { error: string } {
	if ('update' in request) return { text: request.update(before) };

	if ('contents' in request) return { text: request.contents };

	if (before === null)
		return {
			error: `${path} does not exist. Use write_file to create it.`,
		};

	const count = request.old_text
		? before.split(request.old_text).length - 1
		: 0;

	if (count !== 1)
		return {
			error: count
				? `old_text matches ${count} places in ${path}; include more surrounding text.`
				: `old_text was not found in ${path}. Read the file and copy the text exactly.`,
		};

	return {
		text: before.replace(request.old_text, () => request.new_text),
	};
}

// The new text, or why there is nothing to write.
function change_text(
	request: FileRequest,
	before: string | null,
	path: string,
) {
	const after = new_text(request, before, path);

	if (after.error === undefined && after.text === before)
		return { error: `No change: ${path} already has that content.` };

	return after;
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
}): Promise<string> {
	let path = request.path;
	let before: string | null;

	try {
		// From here on `path` is the resolved path.
		({ path } = await writer.resolve(path, signal));
		before = await writer.snapshot(path, signal);
	} catch (error) {
		return `Cannot change ${path}: ${error instanceof Error ? error.message : String(error)}`;
	}

	const after = change_text(request, before, path);

	if (after.error !== undefined) return after.error;
	signal.throwIfAborted();

	// An edit can fit on its own but make the complete file too large.
	const problem = write_text_error(after.text);

	if (problem) return `Cannot change ${path}: ${problem}`;

	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.changes ??= [];
	reply.changes.push({
		path,
		before,
		after: after.text,
		status: 'applying',
	});
	const change: FileChange = reply.changes.at(-1)!;
	reply.text += change_marker(reply.changes.length - 1);

	try {
		const outcome = await writer.write(
			path,
			before,
			after.text,
			signal,
		);

		change.status = outcome;

		if (outcome === 'stale')
			return `${path} changed on disk before the write. Nothing was written; read it again.`;
	} catch (error) {
		change.status = 'failed';
		change.error =
			error instanceof Error ? error.message : String(error);

		return `Writing ${path} failed: ${change.error}`;
	}

	return before === null ? `Created ${path}.` : `Updated ${path}.`;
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
