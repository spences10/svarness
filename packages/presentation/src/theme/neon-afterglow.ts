import type { Theme } from './palettes.ts';

const accent = '#ff00cc';
const link = '#00eaff';
const success = '#ccff00';
const white = '#fff7ff';
const muted = '#8a7fb5';
const operator = '#ff5efc';

export const afterglow_palette: Theme = {
	name: 'Neon Afterglow',
	background: '#06040f',
	surface: '#19103a',
	text: white,
	muted,
	accent,
	border: '#9d4dff',
	success,
	warning: '#ffb000',
	danger: '#ff174f',
	user: white,
	syntax: {
		keyword: accent,
		string: success,
		number: '#ffb000',
		comment: muted,
		function: link,
		type: '#7df9ff',
		punctuation: muted,
		operator,
		variable: white,
	},
	markup: {
		link,
		list: link,
		quote: operator,
		code: success,
	},
};
