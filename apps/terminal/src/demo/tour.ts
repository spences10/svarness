import { pinned_widgets_text } from '@svarness/view';

// The tour's steps in order: what each is called, the phrase that starts it
// and the looser words that also do. `key` lets one step point at another by
// name, so renumbering the tour does not break the text.
export const tour = [
	{
		key: 'components',
		title: 'Markdown and components',
		phrase: 'show me components',
	},
	{
		key: 'widget',
		title: 'Live widget',
		phrase: 'watch the greeting',
	},
	{
		key: 'pins',
		title: pinned_widgets_text,
		phrase: 'pin the widgets',
	},
	{
		key: 'thinking',
		title: 'Thinking',
		phrase: 'show your thinking',
	},
	{
		key: 'auto',
		title: 'Edit in auto mode',
		phrase: 'fix the greeting',
	},
	{ key: 'ask', title: 'Ask mode review', phrase: 'review an edit' },
	{ key: 'undo', title: 'Undo, rewind and branch', phrase: 'undo' },
	{ key: 'images', title: 'Images', phrase: 'attach an image' },
	{
		key: 'context',
		title: 'Context sidecar',
		phrase: 'context sidecar',
	},
	{ key: 'view', title: 'Model-written view', phrase: 'make a view' },
	{
		key: 'guardrails',
		title: 'Guardrails',
		phrase: 'outside the project',
	},
	{ key: 'shell', title: 'Shell commands', phrase: 'run a command' },
	{ key: 'web', title: 'Browser twin', phrase: 'browser twin' },
	{ key: 'usage', title: 'Usage', phrase: 'usage' },
	{
		key: 'providers',
		title: 'Real models',
		phrase: 'use a real model',
	},
] as const;

export type StepKey = (typeof tour)[number]['key'];

// Looser wording for each step, tried in this order: the first match wins, so
// the narrower steps come before the ones whose words they contain.
export const step_words: readonly [StepKey, RegExp][] = [
	['pins', /\b(pins?|pinned|unpin)\b/i],
	['components', /\b(components?|markdown|showcase|show me)\b/i],
	['widget', /^watch\b|\bwidgets?\b/i],
	['thinking', /\b(thinking|thought|reasoning)\b/i],
	['auto', /^(edit|change|fix|update)\b|\bauto mode\b/i],
	['ask', /\b(ask mode|review)\b/i],
	['undo', /\b(undo|rewind|branch(ing)?)\b/i],
	[
		'images',
		/\b(images?|pictures?|screenshots?|attach(ing|ments?)?)\b/i,
	],
	['context', /\b(context|sidecar|changelog)\b/i],
	['view', /\bviews?\b/i],
	['guardrails', /\b(guardrails?|outside|denylist|secrets?)\b/i],
	['shell', /\b(shell|commands?|run_command)\b/i],
	['web', /\b(browser|web|twin)\b/i],
	['usage', /\busage\b/i],
	[
		'providers',
		/\b(providers?|login|log in|real models?|api key)\b/i,
	],
];

export const step_number = (key: StepKey) =>
	tour.findIndex((step) => step.key === key) + 1;

export const tour_list = tour
	.map((step, i) => `${i + 1}. ${step.title} (_${step.phrase}_)`)
	.join('\n');

export const welcome = [
	'**Welcome to the offline tour**',
	'',
	'Only the model is scripted. Files, checks, widgets, views, storage and the web page are real, in a scratch folder.',
	'',
	'Type a number, the words in brackets, or `next`:',
	'',
	tour_list,
	'',
	'Type `1` to start. `tour` lists these again.',
].join('\n');

export const next_line = (n: number) =>
	n < tour.length
		? `Next: step ${n + 1}, ${tour[n].title}. Type \`next\` or \`${n + 1}\`.`
		: 'That was the last step. Type `tour` to list them again.';

// A step typed as a number: `3`, `step 3`, `12.`. Undefined when out of range.
export function numbered_step(prompt: string) {
	const number = /^(?:step\s*)?(\d{1,2})\s*[.)]?$/i.exec(prompt);
	const n = number ? +number[1] : 0;

	return n >= 1 && n <= tour.length ? n : undefined;
}

// A step asked for in words: its phrase or something close to it.
export function worded_step(prompt: string) {
	const key = step_words.find(([, words]) => words.test(prompt))?.[0];

	return key && step_number(key);
}
