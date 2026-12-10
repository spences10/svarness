// Browser-safe. The line diff is its own '@svarness/view/diff' entry point.
export { bar, sparkline } from './bars.ts';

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
	type AgentArchive,
	type AgentRow,
	type AgentSource,
	type AgentsPort,
	type EndedAgent,
} from './agents.ts';

export {
	branch_diff_files,
	branch_diff_lines,
	type BranchFileDiff,
} from './branch-diff.ts';

export {
	change_label,
	command_detail,
	command_label,
	command_line,
	command_one_line,
	cut_to,
	opens_failed,
	output_line_count,
	output_summary,
	command_outcome,
	command_tone,
	is_created,
	output_tail,
	review_note,
	type CommandTone,
} from './command.ts';

export {
	source_output,
	source_rows,
	type SourceOutput,
	type SourceRow,
} from './command-source.ts';

export { chart_rows, tree_entries } from './directive-data.ts';

export {
	agent_usage_text,
	ago,
	ago_short,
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
} from './format.ts';

export {
	highlight,
	language_of,
	token_color,
	type Segment,
} from './highlight.ts';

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
} from './theme.ts';

export {
	usage_scopes,
	usage_unavailable,
	type UsageScope,
	type UsageSummary,
	type UsageTotals,
} from '@svarness/core';

export { queue_when } from './queue.ts';

export {
	format_elapsed,
	latest_line,
	thinking_label,
} from './thinking.ts';

export {
	block_lines,
	cap_message,
	split_message,
	type MessageBlock,
	type MessagePiece,
} from './user-message.ts';

export {
	git_tone,
	widget_args_text,
	widget_tone,
	type Tone,
} from './widget.ts';

export {
	clip_segments,
	code_lines,
	diff_rows,
	path_language,
	type DiffKind,
	type DiffRow,
} from './code-lines.ts';

export {
	mode_label,
	status_words,
	type StatusInput,
} from './status.ts';

export {
	spinner_frames,
	tab_state,
	tab_title,
	type TabState,
} from './tab-title.ts';

export * from './splash/index.ts';

export * from './wording/index.ts';

export * from './hash.ts';
