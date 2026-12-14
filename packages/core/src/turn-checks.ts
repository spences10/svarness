import type { ChatMessage } from '@svarness/domain';

// Markdown about the files a turn changed, or undefined for nothing to say.
export type ChangeReporter = (
	files: readonly string[],
	signal: AbortSignal,
) => Promise<string | undefined>;

// The paths of the changes that were applied, each once.
export const applied_paths = (replies: readonly ChatMessage[]) => [
	...new Set(
		replies.flatMap(
			(reply) =>
				reply.changes
					?.filter((change) => change.status === 'applied')
					.map((change) => change.path) ?? [],
		),
	),
];

// Append the extension report unless the turn was stopped or discarded.
export async function append_report(
	report: ChangeReporter,
	files: readonly string[],
	reply: ChatMessage,
	signal: AbortSignal,
	live: () => boolean,
) {
	let text: string | undefined;

	try {
		text = (await report(files, signal))?.trim();
	} catch (error) {
		text = `Reporting on the changed files failed: ${error instanceof Error ? error.message : String(error)}`;
	}

	if (!text || !live() || signal.aborted) return;

	const gap =
		!reply.text || reply.text.endsWith('\n\n') ? '' : '\n\n';

	reply.text += `${gap}${text}\n\n`;
}
