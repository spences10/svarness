import type { LanguageFactory, LanguageFn } from '@twinkleplop/core';
import { tokenize as bash } from '@twinkleplop/bash';
import { tokenize as css } from '@twinkleplop/css';
import { tokenize as diff } from '@twinkleplop/diff-basic';
import { tokenize as html } from '@twinkleplop/html';
import { tokenize as javascript } from '@twinkleplop/javascript';
import { tokenize as json } from '@twinkleplop/json';
import { tokenize as markdown } from '@twinkleplop/markdown';
import { tokenize as python } from '@twinkleplop/python';
import { tokenize as rust } from '@twinkleplop/rust';
import { tokenize as sql } from '@twinkleplop/sql';
import { tokenize as svelte } from '@twinkleplop/svelte';
import { tokenize as typescript } from '@twinkleplop/typescript';
import { tokenize as yaml } from '@twinkleplop/yaml';
import type { Theme } from './theme';

const factories: Record<string, LanguageFactory> = {
	typescript,
	javascript,
	svelte,
	json,
	bash,
	css,
	html,
	markdown,
	python,
	rust,
	sql,
	yaml,
	diff,
};

const aliases: Record<string, string> = {
	ts: 'typescript',
	tsx: 'typescript',
	mts: 'typescript',
	cts: 'typescript',
	js: 'javascript',
	jsx: 'javascript',
	mjs: 'javascript',
	cjs: 'javascript',
	jsonc: 'json',
	json5: 'json',
	sh: 'bash',
	shell: 'bash',
	zsh: 'bash',
	console: 'bash',
	htm: 'html',
	md: 'markdown',
	py: 'python',
	rs: 'rust',
	yml: 'yaml',
	patch: 'diff',
};

const compiled = new Map<string, LanguageFn>();

// The language of a fence info string ("ts title=x" gives typescript), or undefined.
export function language_of(info: unknown): string | undefined {
	if (typeof info !== 'string') return undefined;
	const word = info.trim().split(/[\s{]/)[0].toLowerCase();
	const name = aliases[word] ?? word;
	return name in factories ? name : undefined;
}

export type Segment = { text: string; color?: string };

// Token type names across the twinkleplop grammars, grouped into the theme's syntax colours.
const groups: Record<string, string[]> = {
	keyword: [
		'keyword',
		'builtin',
		'decorator',
		'boolean',
		'null',
		'attr_sigil',
		'doctype',
		'svelte_block',
		'svelte_directive',
		'tag_name',
		'selector',
		'bit',
		'inserted_marker',
		'deleted_marker',
		'changed_marker',
		'heading_marker',
		'list_marker',
	],
	string: [
		'string',
		'template',
		'string_escape',
		'regex',
		'url',
		'url_link',
		'attribute',
		'raw_code_block',
		'code',
	],
	number: ['number', 'unit', 'constant', 'lifetime'],
	comment: ['comment'],
	function: ['function', 'heading', 'selector_id', 'selector_class'],
	type: [
		'type',
		'class_name',
		'namespace',
		'variant',
		'selector_pseudo',
		'label',
	],
	punctuation: ['punctuation', 'hr', 'blockquote_marker'],
	operator: ['operator'],
	variable: [
		'variable',
		'css_variable',
		'property',
		'parameter',
		'attr_name',
		'expression',
	],
};
// Diff markers read as changes, not as syntax.
const diff_colors = {
	inserted: 'success',
	deleted: 'danger',
	changed: 'warning',
} as const;
const group_of = new Map<string, string>();
for (const [group, types] of Object.entries(groups))
	for (const type of types) group_of.set(type, group);

// Colour a code string. While `open` (still streaming), the last unstable lines stay plain
// so a half-typed token never flashes a colour it will lose.
export function highlight(
	code: string,
	language: string | undefined,
	theme: Theme,
	open = false,
): Segment[] {
	if (!language || !code) return [{ text: code }];
	let tokenizer = compiled.get(language);
	if (!tokenizer) {
		tokenizer = factories[language]();
		compiled.set(language, tokenizer);
	}
	let result;
	try {
		result = tokenizer(code, { open });
	} catch {
		return [{ text: code }];
	}
	const limit = open ? (result.stable_end ?? 0) : code.length;
	const colors = result.token_types.map((type) => {
		if (type in diff_colors)
			return theme[diff_colors[type as keyof typeof diff_colors]];
		const group = group_of.get(type);
		return group
			? theme.syntax[group as keyof Theme['syntax']]
			: undefined;
	});
	const out: Segment[] = [];
	const push = (text: string, color?: string) => {
		if (!text) return;
		const last = out[out.length - 1];
		if (last && last.color === color) last.text += text;
		else out.push({ text, color });
	};
	const { tokens } = result;
	let at = 0;
	for (let i = 0; i + 2 < tokens.length; i += 3) {
		const start = tokens[i + 1];
		const end = tokens[i + 2];
		if (start >= limit) break;
		push(code.slice(at, start));
		const stop = Math.min(end, limit);
		push(code.slice(start, stop), colors[tokens[i]]);
		at = stop;
	}
	push(code.slice(at));
	return out;
}
