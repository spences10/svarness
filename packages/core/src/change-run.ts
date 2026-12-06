// The edit_file / write_file flow: resolve the path, record the change in
// the reply, wait for review when one is due, then write it.
import type { Decision } from './command-run';
import type {
	ChangeRequest,
	ChatMessage,
	FileChange,
	Mode,
	WorkspaceWriter,
} from './contracts';
import { change_marker } from './markers';

const error_text = (error: unknown) =>
	error instanceof Error ? error.message : String(error);

// The file text after the request, or why it cannot apply.
function new_text(
	request: ChangeRequest,
	before: string | null,
	path: string,
): { text: string; error?: undefined } | { error: string } {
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

export async function run_change({
	writer,
	reply,
	request,
	signal,
	mode,
	wait,
}: {
	writer: WorkspaceWriter;
	reply: ChatMessage;
	request: ChangeRequest;
	signal: AbortSignal;
	mode: Mode;
	wait: () => Promise<Decision>;
}): Promise<string> {
	let path = request.path;
	let before: string | null, review: boolean;

	try {
		// From here on `path` is the writer's resolved path, so the review
		// decision and the write are about the same file.
		({ path, review } = await writer.resolve(path, signal));
		before = await writer.snapshot(path, signal);
	} catch (error) {
		return `Cannot change ${path}: ${error_text(error)}`;
	}

	const after = new_text(request, before, path);

	if (after.error !== undefined) return after.error;

	if (after.text === before)
		return `No change: ${path} already has that content.`;
	signal.throwIfAborted();

	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.changes ??= [];
	reply.changes.push({
		path,
		before,
		after: after.text,
		// The policy can require review (writes outside the workspace) even in auto mode.
		status: review || mode === 'ask' ? 'pending' : 'applying',
		// resolve() returns absolute paths only outside the workspace.
		...(path.startsWith('/') && { outside: true }),
	});
	const change: FileChange = reply.changes.at(-1)!;
	reply.text += change_marker(reply.changes.length - 1);
	let amended = false;

	if (change.status === 'pending') {
		const decision = await wait();

		if (!decision.approve) {
			change.status = 'declined';
			signal.throwIfAborted();

			return `The user declined the change to ${path}. Nothing was written. Ask what they want instead of retrying the same change.`;
		}

		if (
			decision.after !== undefined &&
			decision.after !== after.text
		) {
			change.after = decision.after;
			amended = true;
		}

		change.status = 'applying';
	}

	try {
		const outcome = await writer.write(
			path,
			before,
			change.after,
			signal,
		);

		change.status = outcome;

		if (outcome === 'stale')
			return `${path} changed on disk before the write. Nothing was written; read it again.`;
	} catch (error) {
		change.status = 'failed';
		change.error = error_text(error);

		return `Writing ${path} failed: ${change.error}`;
	}

	return (
		(before === null ? `Created ${path}.` : `Updated ${path}.`) +
		(amended
			? ' The user amended the contents before applying; read the file for the final text.'
			: '')
	);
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
