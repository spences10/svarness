import { pinned_widgets_text } from '@svarness/presentation';
import { edit, undo } from './edits.ts';
import { images } from './images.ts';
import { providers } from './providers.ts';
import { shell } from './shell.ts';
import { sidecar } from './sidecar.ts';
import { components, usage } from './talk.ts';
import { thinking } from './thinking.ts';
import { view } from './view.ts';
import { pins, widget } from './widgets.ts';

export const tour = [
	{
		key: 'components',
		title: 'Markdown and components',
		phrase: 'show me components',
		play: components,
	},
	{
		key: 'widget',
		title: 'Live widget',
		phrase: 'watch the greeting',
		play: widget,
	},
	{
		key: 'pins',
		title: pinned_widgets_text,
		phrase: 'pin the widgets',
		play: pins,
	},
	{
		key: 'thinking',
		title: 'Thinking',
		phrase: 'show your thinking',
		play: thinking,
	},
	{
		key: 'edit',
		title: 'Edit a file',
		phrase: 'fix the greeting',
		play: edit,
	},
	{
		key: 'undo',
		title: 'Undo, rewind and branch',
		phrase: 'undo',
		play: undo,
	},
	{
		key: 'images',
		title: 'Images',
		phrase: 'attach an image',
		play: images,
	},
	{
		key: 'context',
		title: 'Context sidecar',
		phrase: 'context sidecar',
		play: sidecar,
	},
	{
		key: 'view',
		title: 'Model-written view',
		phrase: 'make a view',
		play: view,
	},
	{
		key: 'shell',
		title: 'Shell commands',
		phrase: 'run a command',
		play: shell,
	},
	{
		key: 'usage',
		title: 'Usage',
		phrase: 'usage',
		play: usage,
	},
	{
		key: 'providers',
		title: 'Real models',
		phrase: 'use a real model',
		play: providers,
	},
] as const;

export type StepKey = (typeof tour)[number]['key'];

export const step_words: readonly [StepKey, RegExp][] = [
	['pins', /\b(pins?|pinned|unpin)\b/i],
	['components', /\b(components?|markdown|showcase|show me)\b/i],
	['widget', /^watch\b|\bwidgets?\b/i],
	['thinking', /\b(thinking|thought|reasoning)\b/i],
	['edit', /^(edit|change|fix|update)\b/i],
	['undo', /\b(undo|rewind|branch(ing)?)\b/i],
	[
		'images',
		/\b(images?|pictures?|screenshots?|attach(ing|ments?)?)\b/i,
	],
	['context', /\b(context|sidecar|changelog)\b/i],
	['view', /\bviews?\b/i],
	['shell', /\b(shell|commands?|run_command)\b/i],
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
	'Only the model is scripted. Files, widgets, views and storage are real, in a scratch folder.',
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

export function numbered_step(prompt: string) {
	const number = /^(?:step\s*)?(\d{1,2})\s*[.)]?$/i.exec(prompt);
	const n = number ? +number[1] : 0;

	return n >= 1 && n <= tour.length ? n : undefined;
}

export function worded_step(prompt: string) {
	const key = step_words.find(([, words]) => words.test(prompt))?.[0];

	return key && step_number(key);
}
