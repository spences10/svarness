// Errors shown in place of a directive or a view that cannot render.

export const unknown_directive_text = 'unknown directive';

export const wrong_directive_kind_text = (
	kind: string,
	marker: string,
	name: string,
) => `is a ${kind} directive; write it as ${marker}${name}`;

export const view_not_available_text = 'not available';

export const invalid_view_template_text = (
	error: string | undefined,
) => `Invalid view template: ${error}`;

// Shown under a view that had more rows than it may draw.
export const view_cut_text =
	'View cut short: it had too many rows to show.';
