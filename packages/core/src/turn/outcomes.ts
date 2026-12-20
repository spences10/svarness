import type { ChatModel, Turn } from '@svarness/domain';
import type { RevertSummary } from '../change/run.ts';

export function report_revert(
	model: ChatModel,
	turns: readonly Turn[],
	kind: 'undo' | 'rewind',
	files: boolean,
	summary: RevertSummary,
) {
	if (kind === 'undo' && !summary.reverted) return;

	for (const turn of turns)
		model.outcome?.(turn.index, {
			type: 'revert',
			kind,
			files,
			reverted: summary.reverted,
			stale: summary.stale.length,
			failed: summary.failed.length,
		});
}
