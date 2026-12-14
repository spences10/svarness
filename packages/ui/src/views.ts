import type { TreeEntry } from '@svarness/directives';
import type { ThemeColors } from '@svarness/presentation';
import { max_items } from '@svarness/views/runtime';
import { getContext, setContext } from 'svelte';

// For the components a model-written view uses (@svarness/views). Their props come
// from untrusted JSON, so each one is read defensively here.

const view_theme_key = Symbol('view-theme');

export const set_view_theme = (theme: () => ThemeColors) =>
	setContext(view_theme_key, theme);

export function view_theme(): () => ThemeColors {
	const theme = getContext<(() => ThemeColors) | undefined>(
		view_theme_key,
	);

	if (!theme) throw new Error('@svarness/ui: no view theme set.');

	return theme;
}

export const text_of = (value: unknown) => {
	if (typeof value === 'string') return value;

	return typeof value === 'number' || typeof value === 'boolean'
		? String(value)
		: '';
};

export const view_number = (value: unknown, fallback: number) => {
	const n = typeof value === 'string' ? Number(value) : value;

	return typeof n === 'number' && Number.isFinite(n) ? n : fallback;
};

// Chart rows: {label, value} objects with a finite value.
export function view_rows(rows: unknown) {
	if (!Array.isArray(rows)) return [];

	return rows.slice(0, max_items).flatMap((row) => {
		if (!row || typeof row !== 'object') return [];
		const { label, value } = row as Record<string, unknown>;
		const n = view_number(value, NaN);

		return Number.isNaN(n)
			? []
			: [{ label: text_of(label), value: n }];
	});
}

// Tree entries from "a/b/c" paths; a path ending in / is a folder.
export function view_tree(paths: unknown): TreeEntry[] {
	const root: TreeEntry[] = [];

	if (!Array.isArray(paths)) return root;

	for (const path of paths.slice(0, max_items)) {
		if (typeof path !== 'string') continue;
		const parts = path.split('/').filter(Boolean);
		let level = root;
		parts.forEach((part, i) => {
			const folder = i < parts.length - 1 || path.endsWith('/');
			const name = folder ? part + '/' : part;
			let entry = level.find((e) => e.name === name);

			if (!entry) level.push((entry = { name, children: [] }));
			level = entry.children;
		});
	}

	return root;
}
