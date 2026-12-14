// Browser-safe. The line diff is its own '@svarness/view/diff' entry point.
export { bar, sparkline } from './bars.ts';

export * from './mentions.ts';

export * from './mention-search.ts';

export {
	reply_activity,
	type ActivityChange,
	type ActivityFold,
} from './reply-activity.ts';

export { AgentPicker } from './agent-picker.svelte.ts';

export {
	agent_completions,
	agent_row,
	agent_row_text,
	agent_rows,
	ended_agent,
	with_ended,
	type AgentArchive,
	type AgentRow,
	type AgentSource,
	type AgentsPort,
	type EndedAgent,
} from './agents.ts';

export {
	change_label,
	command_detail,
	command_label,
	command_line,
	command_one_line,
	command_outcome,
	command_tone,
	cut_to,
	fit_command,
	is_created,
	opens_failed,
	output_line_count,
	output_summary,
	output_tail,
	type CommandTone,
} from './command.ts';

export { check_log } from './check-log.ts';

export { clip_unbroken } from './clip-unbroken.ts';

export {
	carry_command_folds,
	flip,
	is_open,
	output_key,
	output_toggle,
	track_messages,
} from './command-fold.svelte.ts';

export {
	source_output,
	source_rows,
	type SourceOutput,
	type SourceRow,
} from './command-source.ts';

export { CommandPicking } from './command-picking.svelte.ts';

export {
	clip_line,
	rewind_actions,
	type RewindChoice,
} from './rewind.ts';

export {
	keystroke_from_dom,
	type DomKey,
	type Keystroke,
} from './keys.ts';

export {
	check_box,
	completed_command,
	is_command_start,
	matching_options,
	picker_start,
	step_picker,
	type PickerOption,
} from './command-picker.ts';

export {
	chart_rows,
	read_directive,
	tree_entries,
} from './directive-data.ts';

export {
	agent_usage_text,
	ago,
	ago_short,
	bar_widths,
	compact,
	compaction_label,
	duration_text,
	format_elapsed,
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
	token_style,
	type Segment,
} from './highlight.ts';

export {
	css_code_colors,
	css_theme,
	is_light,
	markup_colors,
	panel_theme,
	syntax_tokens,
	theme_named,
	theme_vars,
	themes,
	type CodeColors,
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

export { queue_rows, queue_when, steers } from './queue.ts';

export {
	latest_line,
	thinking_header,
	thinking_label,
} from './thinking.ts';

export {
	parse_team_message,
	team_message_changes,
	team_message_title,
	user_message_parts,
	type TeamMessage,
	type TeamSender,
} from './team-message.ts';

export {
	block_lines,
	cap_message,
	split_message,
	type MessageBlock,
	type MessagePiece,
} from './user-message.ts';

export {
	check_widget_data,
	file_widget_data,
	git_tone,
	git_widget_data,
	widget_args_text,
	widget_file_lines,
	widget_git_entries,
	widget_text_lines,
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

export { status_words, type StatusInput } from './status.ts';

export {
	spinner_frames,
	tab_state,
	tab_title,
	type TabState,
} from './tab-title.ts';

export * from './splash/index.ts';

export {
	notice_box_id,
	notice_parts,
	notice_text,
	type NoticeContent,
	type NoticeDirective,
	type NoticeLine,
	type NoticePart,
	type StartupNotice,
} from './notice.ts';

export * from './trace.ts';

export * from './trace-activity.ts';

export * from './trace-explorer.svelte.ts';

export * from './wording/index.ts';

export * from './hash.ts';

export {
	cell_padding,
	cell_pieces,
	nodes_of,
	table_layout,
	table_rule,
	wrap_pieces,
	type CellColors,
	type CellStyle,
	type Piece,
	type TableLayout,
} from './markdown-cells.ts';

export {
	fit_widths,
	has_scheme,
	href_of,
	link_target,
	linked_path,
	shown_text,
	type LinkResolver,
	type TextWidth,
} from './markdown-text.ts';
