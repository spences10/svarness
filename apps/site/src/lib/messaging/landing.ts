import type { ReelName } from '#lib/reels.ts';

export const landing_copy = {
	headline: [
		'One coding agent.',
		'Two interfaces.',
		'One conversation.',
	],
	manager_label: 'Package manager',
	start: 'Get started',
	examples: 'See examples',
	demo: 'Try the guided tour',
	demo_note: 'Temporary files. No account or API key.',
	run: 'Start a live session',
	run_note: 'Your model, in your current folder.',
	reel_label: 'Choose a demo',
	reel_controls: {
		play: 'Play demo',
		pause: 'Pause demo',
		replay: 'Replay demo',
		expand: 'Full screen',
		shrink: 'Exit full screen',
	},
	reel_note: 'Scripted demo · Sample data',
	demos: [
		{
			name: 'twin',
			label: 'Terminal + browser',
			caption:
				'Start in the terminal. Open /web and continue the same conversation in your browser.',
			doc: 'web',
		},
		{
			name: 'showreel',
			label: 'Code',
			caption:
				'Add a function, inspect the diff and run its tests without leaving the conversation.',
			doc: 'file-edits',
		},
		{
			name: 'widgets',
			label: 'Widgets',
			caption:
				'Pin a file and Git status to keep an eye on changes as the conversation scrolls.',
			doc: 'widgets',
		},
		{
			name: 'views',
			label: 'Views',
			caption:
				'Ask for a custom view of your project, drawn from the files in your workspace.',
			doc: 'views',
		},
		{
			name: 'agents',
			label: 'Agents',
			caption:
				'Send work to a background agent and get the result in the same conversation.',
			doc: 'agents',
		},
	] satisfies {
		name: ReelName;
		label: string;
		caption: string;
		doc: string;
	}[],
	features: [
		{
			subject: 'watch',
			title: 'Watch the work',
			body: 'Pin a file or Git status beside the conversation. Ask for a chart of test timings or a custom view of your project.',
			links: [
				['Live widgets', 'widgets'],
				['Custom views', 'views'],
				['Tool traces', 'observability'],
			],
		},
		{
			subject: 'parallel',
			title: 'Work in parallel',
			body: 'Have one agent investigate a failure while another works on a fix. Give each its own Git worktree or a remote sandbox.',
			links: [
				['Agents', 'agents'],
				['Sandboxes', 'sandboxes'],
				['Queue and steer', 'queue'],
			],
		},
		{
			subject: 'branch',
			title: 'Change your mind',
			body: 'Undo the latest file edits, rewind to an earlier message or branch the conversation to try a different approach.',
			links: [
				['Undo and rewind', 'undo-rewind-branch'],
				['Session history', 'sessions'],
			],
		},
	],
	tools: [
		['Models', 'providers'],
		['Skills', 'skills'],
		['Extensions', 'custom-extensions'],
		['MCP servers', 'mcp'],
		['Language servers', 'lsp'],
		['Themes', 'settings'],
	],
	steps: [
		[
			'/login',
			'Connect a provider',
			'Sign in or paste an API key. If you already set a provider key in your environment, skip this step.',
		],
		[
			'/model',
			'Choose a model',
			'Pick a model, then try “Find the tests for this project and tell me how to run them.”',
		],
		[
			'/web',
			'Open the browser twin',
			'Follow the local link. Send your next message from the browser and watch it arrive in the terminal.',
		],
	],
	questions: [
		[
			'What does it cost?',
			'svarness is open source under the MIT licence. The guided tour uses a scripted model. For live work, your model provider and any remote sandbox you choose may charge you.',
			'Usage and costs',
			'usage',
		],
		[
			'Which models can I use?',
			'Choose a model from the pi-ai catalogue with /model. Connect your provider with an API key, or sign in where that option is available.',
			'Providers and login',
			'providers',
		],
		[
			'What stays on my machine?',
			'The terminal stores session history locally. The browser twin connects to the terminal on this machine. Live requests send conversation context, including relevant file contents and tool results, to your chosen model provider.',
			'Session storage',
			'sessions',
		],
		[
			'Will it ask before changing files?',
			'File edits apply immediately and shell commands can run without a prompt. Open a changed file to inspect its diff. An extension can intercept a tool call before it runs.',
			'Writing extensions',
			'custom-extensions',
		],
		[
			'What do I need to run it?',
			'Use a terminal with a supported Node.js version. The launcher starts Node with the native renderer flags it needs. The browser is optional.',
			'Installation and troubleshooting',
			'getting-started',
		],
		[
			'Why another coding agent?',
			'svarness is built with Svelte and OpenTUI so the terminal and browser can share UI components. It uses pi-ai for model access. The conversation, tools and session storage belong to svarness.',
			'Components in replies',
			'components',
		],
	],
} as const;
