import type { ChatMessage } from '@svarness/domain';
import { error_text } from '../tool-failure.ts';

export type ChangeReporter = (
	files: readonly string[],
	signal: AbortSignal,
) => Promise<string | undefined>;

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
		text = `Reporting on the changed files failed: ${error_text(error)}`;
	}

	if (!text || !live() || signal.aborted) return;

	const gap =
		!reply.text || reply.text.endsWith('\n\n') ? '' : '\n\n';

	reply.text += `${gap}${text}\n\n`;
}
