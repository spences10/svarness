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
	reel_note: 'Scripted recording · Sample data',
	home_demos: [
		{
			name: 'showreel',
			label: 'File edits',
			caption: 'Watch the empty cart fix and inspect the diff.',
			doc: 'file-edits',
		},
		{
			name: 'components',
			label: 'Components',
			caption: 'Check release readiness and open the failing test.',
			doc: 'components',
		},
		{
			name: 'views',
			label: 'Views',
			caption: 'Find the test suite that doubled CI time.',
			doc: 'views',
		},
		{
			name: 'agents',
			label: 'Agents',
			caption: 'Have two agents investigate a checkout failure.',
			doc: 'agents',
		},
	] as const satisfies readonly SiteDemo[],
} as const;
