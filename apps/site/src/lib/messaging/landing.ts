import type { ReelName } from '#lib/reels.ts';

type SiteDemo = {
	name: ReelName;
	label: string;
	caption: string;
	doc: string;
};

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
	reel_note: 'Terminal recording · Sample data',
	home_demos: [
		{
			name: 'showreel',
			label: 'File edits',
			caption: 'See the greeting fix in the diff for greet.ts.',
			doc: 'file-edits',
		},
		{
			name: 'components',
			label: 'Components',
			caption: 'See a file tree, chart and tip appear in a reply.',
			doc: 'components',
		},
		{
			name: 'views',
			label: 'Views',
			caption: 'Compare the timings from two CI runs in a chart.',
			doc: 'views',
		},
		{
			name: 'agents',
			label: 'Agents',
			caption: 'Follow two background agents as they report back.',
			doc: 'agents',
		},
	] as const satisfies readonly SiteDemo[],
} as const;
