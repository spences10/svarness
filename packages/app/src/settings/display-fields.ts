import {
	activity_field,
	reduce_motion_field,
	spinner_speeds,
	spinners,
	splash_choices,
	themes,
} from '@svarness/view';
import { widget_widths } from '../widgets/pins.ts';

export const theme_field = (palettes = themes) =>
	({
		key: 'theme',
		label: 'Theme',
		hint: 'Colours and syntax styles on both screens, and the browser font.',
		kind: 'choice',
		options: palettes.map(({ name }) => ({
			value: name,
			label: name,
		})),
	}) as const;

export const display_fields = [
	activity_field,
	{
		key: 'widget_width',
		label: 'Widget width',
		hint: 'Preferred width of the terminal column for pinned widgets and the live trace. It shrinks to leave room for chat.',
		kind: 'choice',
		options: widget_widths.map((width) => ({
			value: String(width),
			label: width + ' cols',
		})),
	},
	reduce_motion_field,
	{
		key: 'splash',
		label: 'Splash',
		hint: 'The svarness sign and start-up facts shown in an empty conversation. No animation shows them at once, already lit.',
		kind: 'choice',
		options: splash_choices,
	},
	{
		key: 'tab_title',
		label: 'Tab title',
		hint: 'Set the terminal tab and browser tab title to the session name and project, with a spinner while working, ◉ while a question waits for you, and ○ when idle.',
		kind: 'choice',
		options: [
			{ value: 'on', label: 'On' },
			{ value: 'off', label: 'Off' },
		],
	},
	{
		key: 'title_spinner',
		label: 'Title spinner',
		hint: 'The tab title spinner while the model works.',
		kind: 'choice',
		options: spinners.map((s) => ({
			value: s.value,
			label: s.label,
		})),
	},
	{
		key: 'spinner_speed',
		label: 'Spinner speed',
		hint: 'Time per spinner frame in the tab title.',
		kind: 'choice',
		options: spinner_speeds,
	},
] as const;
