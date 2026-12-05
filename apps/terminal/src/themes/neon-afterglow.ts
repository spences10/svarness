import type { Theme } from '../theme';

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
	markdown: {
		'markup.link': { fg: cyan },
		'markup.link.label': { fg: cyan },
		'markup.link.url': { fg: muted },
		'markup.list': { fg: cyan },
		'markup.quote': { fg: glow },
		'markup.raw': { fg: lime },
		'markup.raw.block': { fg: white },
		comment: { fg: '#75699f' },
		keyword: { fg: pink },
		function: { fg: cyan },
		variable: { fg: white },
		type: { fg: '#7df9ff' },
		operator: { fg: glow },
		punctuation: { fg: muted },
	},
};
