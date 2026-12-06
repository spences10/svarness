// Browser-safe. The line diff needs node:util, so it is the separate
// '@svarness/view/diff' entry point and the page never bundles it.
export { bar, sparkline } from './bars';
export { chart_rows, tree_entries } from './directive-data';
export {
	ago,
	bar_widths,
	compact,
	money,
	safe_href,
	scope_label,
	seconds,
	sparkline_points,
	tokens_text,
	usage_line,
	usage_totals_text,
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
	git_tone,
	widget_args_text,
	widget_tone,
	type Tone,
} from './widget';
