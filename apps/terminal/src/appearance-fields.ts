// The Appearance rows of F2 besides the theme: splash, tab title and its
// spinner (docs/settings.md).
import {
	spinner_speeds,
	splash_choices,
	splash_styles,
	spinners,
} from '@svarness/view';
import type { Field } from './settings.svelte.ts';

export const appearance_fields: readonly Field[] = [
	{
		key: 'splash',
		label: 'Splash',
		hint: 'Show the svarness logo, version and project while a conversation is empty. No animation keeps the logo still.',
		kind: 'choice',
		options: splash_choices,
	},
	{
		key: 'splash_style',
		label: 'Splash style',
		hint: 'The neon icon on its own, or with the LED sign beside it.',
		kind: 'choice',
		options: splash_styles,
	},
	{
		key: 'tab_title',
		label: 'Tab title',
		hint: 'Set the terminal tab and browser tab title to the session name and project, with a spinner while working, ◉ while a review or question waits for you, and ○ when idle.',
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
];
