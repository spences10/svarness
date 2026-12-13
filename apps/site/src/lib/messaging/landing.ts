import type { ReelName } from '#lib/reels.ts';

type SiteDemo = {
	name: ReelName;
	label: string;
	caption: string;
	doc: string;
};

const edits_demo = {
	name: 'showreel',
	label: 'File edits',
	caption:
		'Open the diff for a new function and check the test output.',
	doc: 'file-edits',
} as const;

const views_demo = {
	name: 'views',
	label: 'Views',
	caption: 'Compare the timings from two CI runs in a chart.',
	doc: 'views',
} as const;

const agents_demo = {
	name: 'agents',
	label: 'Agents',
	caption: 'Follow two background agents as they report back.',
	doc: 'agents',
} as const;

export const landing_copy = {
	headline: 'Yes, another coding harness.',
	manager_label: 'Package manager',
	demo: 'Offline tour, no API key',
	run: 'In your project',
	reel_label: 'Choose a demo',
	reel_controls: {
		play: 'Play demo',
		pause: 'Pause demo',
		replay: 'Replay demo',
		expand: 'Full screen',
		shrink: 'Exit full screen',
	},
	reel_note: 'Scripted demo · Sample data',
	home_demos: [
		edits_demo,
		{
			name: 'components',
			label: 'Components',
			caption: 'See a file tree, chart and tip appear in a reply.',
			doc: 'components',
		},
		views_demo,
		agents_demo,
	] satisfies SiteDemo[],
	browser_demos: [
		{
			name: 'twin',
			label: 'Terminal + browser',
			caption:
				'Send a message from the browser and see the reply in the terminal.',
			doc: 'web',
		},
		{ ...edits_demo, label: 'Code' },
		{
			name: 'widgets',
			label: 'Widgets',
			caption: 'Pin a file and Git status beside the conversation.',
			doc: 'widgets',
		},
		views_demo,
		agents_demo,
	] satisfies SiteDemo[],
} as const;
