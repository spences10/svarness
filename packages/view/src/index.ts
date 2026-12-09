// Browser-safe. The line diff is its own '@svarness/view/diff' entry point.
export { bar, sparkline } from './bars';

export {
	agent_completions,
	agent_row,
	agent_row_text,
	agent_rows,
	agents_list_text,
	clamp_selection,
	ended_agent,
	step_selection,
	with_ended,
	type AgentRow,
	type AgentSource,
	type AgentArchive,
	type SavedAgentTranscript,
	type EndedAgent,
	type AgentsPort,
} from './agents';

export {
	branch_diff_files,
	branch_diff_lines,
	type BranchFileDiff,
} from './branch-diff';

export {
	change_label,
	command_detail,
	command_label,
	command_line,
	command_outcome,
	command_tone,
	is_created,
	output_tail,
	review_note,
	type CommandTone,
} from './command';

export { chart_rows, tree_entries } from './directive-data';

export {
	ago,
	ago_short,
	agent_usage_text,
	bar_widths,
	compact,
	compaction_label,
	duration_text,
	meter_text,
	money,
	percent_text,
	reply_ms,
	scope_label,
	seconds,
	side_usage_text,
	sparkline_points,
	tokens_text,
	usage_line,
	usage_totals_text,
	type ShownTotals,
} from './format';

export {
	highlight,
	language_of,
	token_color,
	type Segment,
} from './highlight';

export {
	css_theme,
	is_light,
	markup_colors,
	syntax_tokens,
	theme_vars,
	themes,
	type SyntaxToken,
	type Theme,
	type ThemeColors,
	type ThemeData,
} from './theme';

export {
	usage_scopes,
	usage_unavailable,
	type UsageScope,
	type UsageSummary,
	type UsageTotals,
} from '@svarness/core';

export { queue_when } from './queue';

export {
	format_elapsed,
	latest_line,
	thinking_label,
} from './thinking';

export {
	git_tone,
	widget_args_text,
	widget_tone,
	type Tone,
} from './widget';

export {
	clip_segments,
	code_lines,
	diff_rows,
	path_language,
	type DiffKind,
	type DiffRow,
} from './code-lines';

export { mode_label, status_words, type StatusInput } from './status';

export {
	spinner_frames,
	tab_state,
	tab_title,
	type TabState,
} from './tab-title';

export * from './wording';

export * from './hash';
