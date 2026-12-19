import type { ReelName } from '#lib/reels.ts';

type SiteDemo = {
	name: ReelName;
	label: string;
	compact: string;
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
		shrink: 'Exit full screen',
		expand: 'Full screen',
	},
	reel_note: 'Scripted recording · Sample data',
	workflow_note: 'Scripted recording · Measured results',
	home_demos: [
		{
			name: 'showreel',
			label: 'File edits',
			compact: 'Edits',
			caption: 'Watch the empty cart fix and inspect the diff.',
			doc: 'file-edits',
		},
		{
			name: 'extensions',
			label: 'Extensions',
			compact: 'Exts',
			caption:
				'Build a /review command, then ask it to show only staged files.',
			doc: 'custom-extensions',
		},
		{
			name: 'components',
			label: 'Components',
			compact: 'UI',
			caption: 'Check release readiness and open the failing test.',
			doc: 'components',
		},
		{
			name: 'views',
			label: 'Views',
			compact: 'Views',
			caption:
				'Trace a slower CI run from the suite down to a single test.',
			doc: 'views',
		},
		{
			name: 'art',
			label: 'Pixel art',
			compact: 'Art',
			caption:
				'One prompt, four terminal views. Two follow-ups add a koi pond and a satellite tracker.',
			doc: 'views',
		},
		{
			name: 'agents',
			label: 'Agents',
			compact: 'Agents',
			caption: 'Have two agents investigate a checkout failure.',
			doc: 'agents',
		},
		{
			name: 'workflows',
			label: 'Workflows',
			compact: 'Evals',
			caption: 'One cross-file rename, with and without a reviewer.',
			doc: 'workflows',
		},
	] as const satisfies readonly SiteDemo[],
} as const;
