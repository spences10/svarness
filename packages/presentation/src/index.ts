// Browser-safe rendering helpers. Line diffs and reel recordings have
// their own entry points so the dashboard need not load them.
export { bar, sparkline } from './bars.ts';

export * from './mentions.ts';

export * from './mention-search.ts';

export {
	reply_activity,
	type ActivityFold,
} from './reply-activity.ts';

export { AgentPicker } from './agent-picker.svelte.ts';

export * from './agents.ts';

export * from './command.ts';

export { check_heading, check_log } from './check-log.ts';

export { clip_unbroken } from './clip-unbroken.ts';

export {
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

export {
	clip_line,
	rewind_actions,
	type RewindChoice,
} from './rewind.ts';

export { quit_again_text, type Keystroke } from './keys.ts';

export * from './command-picker.ts';

export * from './directive-data.ts';

export {
	agent_usage_text,
	ago,
	ago_short,
	compact,
	compaction_label,
	disclosure_marker,
	duration_text,
	format_elapsed,
	meter_text,
	money,
	percent_text,
	scope_label,
	seconds,
	side_usage_text,
	tokens_text,
	usage_line,
	usage_totals_text,
	usage_unavailable,
	type ShownTotals,
} from './format.ts';

export {
	highlight,
	language_of,
	token_style,
	type Segment,
} from './highlight.ts';

export {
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

export * from './queue.ts';

export { thinking_header } from './thinking.ts';

export {
	peer_unread_text,
	team_message_changes,
	team_message_title,
	user_message_parts,
	type TeamMessage,
	type TeamSender,
} from './team-message.ts';

export {
	block_lines,
	cap_message,
	more_lines_hint,
	more_lines_text,
	split_message,
	type MessageBlock,
	type MessagePiece,
} from './user-message.ts';

export * from './widget.ts';

export {
	clip_segments,
	code_lines,
	diff_rows,
	path_language,
	type DiffKind,
	type DiffRow,
} from './code-lines.ts';

export * from './status-badge.ts';

export * from './tab-title.ts';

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

export * from './hash.ts';

export {
	cell_padding,
	cell_pieces,
	inline_directive,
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
	nodes_of,
	type LinkResolver,
	type TextWidth,
} from './markdown-text.ts';
