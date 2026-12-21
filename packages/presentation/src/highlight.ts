import type { SyntaxToken } from '@svarness/domain';
import { tokenize as bash } from '@twinkleplop/bash';
import type { LanguageFactory, LanguageFn } from '@twinkleplop/core';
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
import type { CodeColors } from './theme/palettes.ts';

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

export function code_label(info: unknown) {
	return typeof info === 'string' ? info.trim() : '';
}

export function language_of(info: unknown): string | undefined {
	const word = code_label(info).split(/[\s{]/)[0].toLowerCase();
	const name = aliases[word] ?? word;

	return Object.hasOwn(factories, name) ? name : undefined;
}

export type Segment = { text: string; token?: string };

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

const diff_colors = {
	inserted: 'success',
	deleted: 'danger',
	changed: 'warning',
} as const;

const diff_tokens = new Set(Object.keys(diff_colors));

export function token_style(
	token: string | undefined,
	theme: CodeColors,
) {
	if (!token) return {};

	if (diff_tokens.has(token))
		return {
			fg: theme[diff_colors[token as keyof typeof diff_colors]],
		};

	const group = token as SyntaxToken;

	return { fg: theme.syntax[group], ...theme.styles?.[group] };
}

const group_of = new Map<string, string>();

for (const [group, types] of Object.entries(groups))
	for (const type of types) group_of.set(type, group);

export function highlight(
	code: string,
	language: string | undefined,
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

	const line_start = open
		? Math.max(limit, code.lastIndexOf('\n') + 1)
		: limit;

	const names = result.token_types.map((type) =>
		diff_tokens.has(type) ? type : group_of.get(type),
	);

	const out: Segment[] = [];

	const push = (text: string, token?: string) => {
		if (!text) return;
		const last = out[out.length - 1];

		if (last && last.token === token) last.text += text;
		else out.push({ text, token });
	};

	const { tokens } = result;
	let at = 0;

	for (let i = 0; i + 2 < tokens.length; i += 3) {
		const start = tokens[i + 1];
		const end = tokens[i + 2];

		if (start >= limit && start < line_start) continue;
		push(code.slice(at, start));
		const stop = start >= line_start ? end : Math.min(end, limit);
		push(code.slice(start, stop), names[tokens[i]]);
		at = stop;
	}

	push(code.slice(at));

	return out;
}
