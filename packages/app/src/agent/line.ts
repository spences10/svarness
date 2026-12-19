import type { AgentRow } from '@svarness/presentation';
import { clip_label } from '../status.ts';

export const panel_rows = 4;

export function agent_line(
	row: AgentRow,
	width: number,
	selected: boolean,
) {
	const mark = selected ? '›' : ' ';

	const parts = [
		row.name,
		row.status,
		row.detail,
		row.branch && `⎇ ${row.branch}`,
	].filter(Boolean);

	return clip_label(`${mark} ${parts.join(' · ')}`, width);
}
