import type { Theme } from './theme.ts';

// Port of spences10/my-pi's packages/pi-themes/themes/neon-afterglow.json.
const pink = '#ff00cc';
const cyan = '#00eaff';
const lime = '#ccff00';
const white = '#fff7ff';
const muted = '#8a7fb5';
const glow = '#ff5efc';

export const neon_afterglow: Theme = {
	name: 'Neon Afterglow',
	background: '#06040f',
	surface: '#19103a',
	text: white,
	muted,
	accent: pink,
	border: '#9d4dff',
	success: lime,
	warning: '#ffb000',
	danger: '#ff174f',
	user: white,
	syntax: {
		keyword: pink,
		string: lime,
		number: '#ffb000',
		comment: muted,
		function: cyan,
		type: '#7df9ff',
		punctuation: muted,
		operator: glow,
		variable: white,
	},
	markup: {
		link: cyan,
		list: cyan,
		quote: glow,
		code: lime,
	},
};
