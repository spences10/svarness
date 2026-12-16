import type {
	ChangeRequest,
	ChatMessage,
	FileChange,
	WorkspaceWriter,
} from '@svarness/domain';
import { change_marker } from './markers.ts';

type FileRequest =
	| ChangeRequest
	| { path: string; update(before: string | null): string };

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
		({ path } = await writer.resolve(path, signal));
		before = await writer.snapshot(path, signal);
	} catch (error) {
		return `Cannot change ${path}: ${error instanceof Error ? error.message : String(error)}`;
	}

	const after = change_text(request, before, path);

	if (after.error !== undefined) return after.error;
	signal.throwIfAborted();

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

export async function revert_change(
	writer: WorkspaceWriter,
	change: FileChange,
	signal: AbortSignal,
): Promise<'reverted' | 'stale' | 'failed'> {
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
	stale: string[];
	failed: string[];
};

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
