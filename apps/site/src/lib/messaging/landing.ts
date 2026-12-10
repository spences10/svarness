/**
 * The landing page's words. Each feature links to the doc that
 * describes it; check a claim against that doc and the code before
 * changing it.
 */
export const landing_copy = {
	lead: 'There are plenty of good coding agents. This one exists because Svelte turned out to be a nice way to draw one: replies are live components, and the same session runs in your terminal and your browser. It is young, it runs on Node 26.4 or later, and it leans on Pi for models and logins.',
	reel_label: 'One task in svarness, from question to passing test',
	/** The play button on every reel. */
	reel_controls: { play: 'Play the reel', pause: 'Pause the reel' },
	reel_note:
		'These are the browser twin’s real components, played by a script with made-up data.',
	manager_label: 'Package manager',
	install_label: 'Run it in your project',
	demo_note: 'No account yet? The guided tour uses a scripted model:',
	read_docs: 'Read the docs',
	features_title: 'What it does',
	read_more: 'Read about',
	features: [
		{
			id: 'components',
			reel: 'components',
			title: 'Live components in replies',
			body: 'Replies are Markdown with small components the model places: callouts, bar charts and sparklines, file trees, progress and collapsible details. Each one gets data only, never code.',
			doc: 'components',
		},
		{
			id: 'web',
			reel: 'review',
			title: 'A browser twin of the session',
			body: '/web opens the same conversation in a local page. Read, send, queue, review changes and watch pinned widgets there while the terminal stays in charge. It listens on 127.0.0.1 behind a random token.',
			doc: 'web',
		},
		{
			id: 'models',
			reel: null,
			title: 'Bring your own model',
			body: 'Any provider in the pi-ai catalogue. /login stores a key, or signs in where the provider allows it, and /model picks the model. A provider’s API key in the environment works too.',
			doc: 'providers',
		},
		{
			id: 'guardrails',
			reel: 'shell',
			title: 'Shell and guardrails',
			body: 'The model edits files and runs commands. Auto mode applies edits at once; ask mode shows each one first, and commands follow the same rule or always wait for review. Writes outside the workspace are reviewed, and the file tools never touch a secrets denylist.',
			doc: 'guardrails',
		},
		{
			id: 'queue',
			reel: 'queue',
			title: 'Queue and steer',
			body: 'Keep typing while it works. Enter queues a message for when the turn ends; Ctrl+Enter steers the running turn at its next tool step. Edit or drop queued items before they go.',
			doc: 'queue',
		},
		{
			id: 'widgets',
			reel: 'widgets',
			title: 'Pinned widgets',
			body: 'A widget is a tool result that stays live: a file, git status, your check command, usage. Pin one and it stays beside the conversation as it scrolls, in both apps.',
			doc: 'widgets',
		},
		{
			id: 'skills',
			reel: 'skills',
			title: 'Skills and project instructions',
			body: 'AGENTS.md and agent skills load the way Pi loads them: the model sees each skill’s name and description and reads the whole skill when a task matches.',
			doc: 'skills',
		},
		{
			id: 'thinking',
			reel: 'thinking',
			title: 'Thinking you can open',
			body: 'Reasoning shows as a collapsed block with its latest line and how long it took. Open it to read the rest. Pick the level, from Off to Max, where the model offers it.',
			doc: 'thinking',
		},
	],
	closing: {
		title: 'Try it in the project you are in',
		body: 'The workspace is the current folder. Type / to browse commands.',
	},
} as const;

export type Feature = (typeof landing_copy.features)[number];
