import type { AgentRow } from '@svarness/view';
import { clip_label } from '../status.ts';

// Rows the panel shows at once; the window follows the selection.
export const panel_rows = 4;

// The first row of the window, so the selected row stays inside it.
export const window_start = (
	count: number,
	selected: number | undefined,
	size = panel_rows,
) => Math.max(0, Math.min((selected ?? 0) - size + 1, count - size));

const row_mark = (selected: boolean, opened: boolean) => {
	if (selected) return '›';

	return opened ? '●' : ' ';
};

// One panel row in `width` columns: › selected, ● opened, then name,
// status, the tool or latest status, and the branch. The tail is cut first.
export function agent_line(
	row: AgentRow,
	width: number,
	selected: boolean,
	opened: boolean,
) {
	const mark = row_mark(selected, opened);

	const parts = [
		row.name,
		row.status,
		row.detail,
		row.branch && `⎇ ${row.branch}`,
	].filter(Boolean);

	return clip_label(`${mark} ${parts.join(' · ')}`, width);
}
