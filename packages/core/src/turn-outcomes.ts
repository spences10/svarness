import type { RevertSummary } from './change-run.ts';
import type { ChatModel } from './contracts.ts';
import type { Turn } from './turns.ts';

// Tells the model's log that `turns` were reverted: an undo of one turn's
// file changes (nothing when none were reverted), or a rewind that dropped
// them, with or without their file changes. The counts are the whole
// operation's.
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
