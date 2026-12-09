// The edit_file / write_file flow: resolve the path, record the change in
// the reply, wait for review when one is due, then write it. Undo lives
// here too.
import type { Decision } from './command-run.ts';
import type {
	ChangeRequest,
	ChatMessage,
	FileChange,
	Mode,
	WorkspaceWriter,
} from './contracts.ts';
import { change_marker } from './markers.ts';
import { rule_advice } from './command-run.ts';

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

// What the model is told when a coding rule stops the change, which is
// recorded as blocked and not written; undefined when no rule does.
function refused(
	writer: WorkspaceWriter,
	reply: ChatMessage,
	path: string,
	before: string | null,
	after: string,
) {
	const error = writer.blocked?.({ path, before, after });

	if (!error) return undefined;
	reply.changes ??= [];
	reply.changes.push({
		path,
		before,
		after,
		status: 'blocked',
		error,
	});
	reply.text += change_marker(reply.changes.length - 1);

	return `Blocked by a rule: nothing was written to ${path}. ${error} ${rule_advice}`;
}

// A change as recorded in the reply: pending when it is to be reviewed.
function proposal(
	path: string,
	before: string | null,
	after: string,
	reviewed: boolean,
	reason?: string,
): FileChange {
	return {
		path,
		before,
		after,
		status: reviewed ? 'pending' : 'applying',
		// resolve() returns absolute paths only outside the workspace.
		...(path.startsWith('/') && { outside: true }),
		...(reason && { reason }),
		...(reviewed && { asked_at: Date.now() }),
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
	request: FileRequest;
	signal: AbortSignal;
	mode: Mode;
	wait: () => Promise<Decision>;
}): Promise<string> {
	let path = request.path;
	let before: string | null, review: boolean;
	let reason: string | undefined;

	try {
		// From here on `path` is the resolved path: review and write agree.
		({ path, review, reason } = await writer.resolve(path, signal));
		before = await writer.snapshot(path, signal);
	} catch (error) {
		return `Cannot change ${path}: ${error instanceof Error ? error.message : String(error)}`;
	}

	const after = change_text(request, before, path);

	if (after.error !== undefined) return after.error;
	signal.throwIfAborted();

	const blocked = refused(writer, reply, path, before, after.text);

	if (blocked) return blocked;

	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.changes ??= [];
	// The policy can require review (writes outside the workspace) even in auto mode.
	reply.changes.push(
		proposal(
			path,
			before,
			after.text,
			review || mode === 'ask',
			reason,
		),
	);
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
		change.error =
			error instanceof Error ? error.message : String(error);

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
