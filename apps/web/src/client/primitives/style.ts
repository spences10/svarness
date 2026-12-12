import type { BoxProps, MeaningProps, Side } from '@svarness/ui';

// A terminal cell is 1ch across and 1lh down.
const across = (cells: number) => `${cells}ch`;
const down = (cells: number) => `${cells}lh`;

const size = (
	value: number | `${number}%`,
	unit: (n: number) => string,
) => (typeof value === 'number' ? unit(value) : value);

const all_sides: readonly Side[] = ['top', 'right', 'bottom', 'left'];

// Inline styles for a Box. Padding is the padding the cells asked for; a
// border is a 1px line, not a cell.
export function box_style(
	props: Omit<BoxProps, 'children' | 'onclick'>,
): string {
	const css: string[] = [
		'display:flex',
		`flex-direction:${props.flexDirection ?? 'column'}`,
		'box-sizing:border-box',
		'min-width:0',
	];

	const row = props.flexDirection === 'row';

	if (props.gap)
		css.push(`gap:${row ? across(props.gap) : down(props.gap)}`);

	const pad = (side: Side) => {
		const horizontal = side === 'left' || side === 'right';

		const cells =
			(side === 'left' ? props.paddingLeft : undefined) ??
			(horizontal ? props.paddingX : props.paddingY) ??
			props.padding;

		if (cells)
			css.push(
				`padding-${side}:${horizontal ? across(cells) : down(cells)}`,
			);
	};

	for (const side of all_sides) pad(side);

	if (props.margin)
		css.push(`margin:${down(props.margin)} ${across(props.margin)}`);

	if (props.marginTop)
		css.push(`margin-top:${down(props.marginTop)}`);

	if (props.marginLeft)
		css.push(`margin-left:${across(props.marginLeft)}`);

	if (props.border) {
		const sides = props.border === true ? all_sides : props.border;

		for (const side of sides)
			css.push(
				`border-${side}:1px solid ${props.borderColor ?? 'currentColor'}`,
			);
	}

	if (props.rounded && props.border) css.push('border-radius:6px');

	// The title is placed against this box's top edge.
	if (props.title) css.push('position:relative');

	if (props.backgroundColor)
		css.push(`background:${props.backgroundColor}`);

	if (props.width !== undefined)
		css.push(`width:${size(props.width, across)}`);

	if (props.max_width !== undefined)
		css.push(`max-width:${size(props.max_width, across)}`);

	if (props.height !== undefined)
		css.push(`height:${size(props.height, down)}`);

	if (props.flexGrow !== undefined)
		css.push(`flex-grow:${props.flexGrow}`);

	if (props.flexShrink !== undefined)
		css.push(`flex-shrink:${props.flexShrink}`);

	if (props.alignItems) css.push(`align-items:${props.alignItems}`);

	if (props.justifyContent)
		css.push(`justify-content:${props.justifyContent}`);

	if (props.scroll_x) css.push('overflow-x:auto');

	return css.join(';');
}

// Inline styles for Text and Span.
export function text_style(props: {
	fg?: string;
	bg?: string;
	bold?: boolean;
	italic?: boolean;
	strike?: boolean;
	pre?: boolean;
	wrap?: boolean;
}): string {
	const css: string[] = [];

	if (props.fg) css.push(`color:${props.fg}`);

	if (props.bg) css.push(`background:${props.bg}`);

	if (props.bold) css.push('font-weight:700');

	if (props.italic) css.push('font-style:italic');

	if (props.strike) css.push('text-decoration:line-through');

	if (props.pre)
		css.push(props.wrap ? 'white-space:pre-wrap' : 'white-space:pre');

	return css.join(';');
}

// The ARIA attributes for a piece of drawing: its role, and whether it is
// only decoration. A clickable piece (marked role="button" where it is
// drawn) says if it is open.
export type AriaAttributes = {
	role?: string;
	'aria-hidden'?: 'true';
	'aria-expanded'?: 'true' | 'false';
	'aria-level'?: number;
	'aria-checked'?: 'true' | 'false';
	'aria-readonly'?: 'true';
};

const flag = (on: boolean) => (on ? 'true' : 'false');

export function aria(
	props: MeaningProps,
	clickable = false,
): AriaAttributes {
	if (props.decorative) return { 'aria-hidden': 'true' };

	if (clickable)
		return {
			'aria-expanded':
				props.expanded === undefined
					? undefined
					: flag(props.expanded),
		};

	if (!props.role) return {};

	const checkbox = props.role === 'checkbox';

	return {
		role: props.role,
		'aria-level':
			props.role === 'heading' && props.level
				? props.level
				: undefined,
		'aria-checked': checkbox
			? flag(props.checked === true)
			: undefined,
		'aria-readonly': checkbox ? 'true' : undefined,
	};
}

// A box's title, set into its top border: half a line above the box's own
// top edge, over a patch of the box's background that hides the line.
export const title_style = (props: {
	titleColor?: string;
	backgroundColor?: string;
}) =>
	[
		'position:absolute',
		'top:-0.5lh',
		'left:1ch',
		'padding:0 0.5ch',
		'white-space:pre',
		props.titleColor ? `color:${props.titleColor}` : '',
		props.backgroundColor
			? `background:${props.backgroundColor}`
			: '',
	]
		.filter(Boolean)
		.join(';');
