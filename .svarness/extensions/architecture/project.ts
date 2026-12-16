import { lstatSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import { top_level_names } from '../../../tools/checks/declarations.ts';
import {
	eval_fixture,
	source_files,
	test_file,
} from '../../../tools/checks/files.ts';
import { vendored_paths } from '../../../tools/checks/policy.ts';
import { oversized } from '../../../tools/checks/size.ts';
import { script_regions } from '../../../tools/checks/source.ts';
import { test_windows } from '../../../tools/checks/test-copies.ts';

const roots = ['apps', 'packages', 'extensions', 'tools', 'scripts'];

export function project_path(root: string, path: string) {
	const file = relative(root, resolve(root, path));

	if (
		!roots.includes(file.split('/')[0]) ||
		!/\.(?:[jt]sx?|svelte)$/.test(file)
	)
		return;

	if (
		eval_fixture.test(file) ||
		vendored_paths.some((p) => file.startsWith(p))
	)
		return;

	return file;
}

// A component can have incomplete markup between edits. Don't let that
// prevent the next edit (including the repair) anywhere in the project.
function parsed_items<T>(file: string, parse: () => T[]): T[] {
	try {
		return parse();
	} catch (error) {
		if (!file.endsWith('.svelte')) throw error;

		return [];
	}
}

const symbol_terms = (name: string) =>
	new Set(
		name
			.replace(/([a-z])([A-Z])/g, '$1 $2')
			.toLowerCase()
			.split(/[^a-z0-9]+/)
			.filter(Boolean),
	);

function owner_names(file: string, text: string) {
	if (test_file.test(file)) return [];
	const [group, folder] = file.split('/');

	const owner = ['tools', 'scripts'].includes(group)
		? 'root'
		: `${group}/${folder}`;

	return top_level_names(file, text).map((item) => ({
		...item,
		file,
		owner,
		terms: symbol_terms(item.name),
	}));
}

function copies(file: string, text: string) {
	if (!file.endsWith('.svelte')) return test_windows(file, text);

	// Scan each script as TypeScript and report lines in the component.
	return script_regions(file, text).flatMap(({ start, parsed }) => {
		const offset = text.slice(0, start).split('\n').length - 1;

		return test_windows(`${file}.ts`, parsed.text).map(
			({ key, line }) => ({ key, line: offset + line }),
		);
	});
}

// Keep the text and small lookups, never a project's worth of syntax trees.
export function review_source(
	file: string,
	text: string,
	stamp?: string,
) {
	let names: ReturnType<typeof owner_names> | undefined;
	let windows: ReturnType<typeof copies> | undefined;

	return {
		file,
		text,
		stamp,
		sizes: () => parsed_items(file, () => oversized(file, text)),
		names: () =>
			(names ??= parsed_items(file, () => owner_names(file, text))),
		windows: () =>
			(windows ??= parsed_items(file, () => copies(file, text))),
	};
}

export type Source = ReturnType<typeof review_source>;

export type Sources = Map<string, Source>;

// A snapshot also catches untracked files, edits from another session and
// shell changes to already-dirty files. Never follow a source symlink.
export function project_snapshot(
	root: string,
	previous: Sources,
): Sources {
	const files: Sources = new Map();

	for (const group of roots) {
		const directory = resolve(root, group);

		if (
			!lstatSync(directory, { throwIfNoEntry: false })?.isDirectory()
		)
			continue;

		for (const path of source_files(directory)) {
			const file = project_path(root, path);

			if (!file) continue;

			const stat = lstatSync(path, {
				throwIfNoEntry: false,
				bigint: true,
			});

			if (!stat?.isFile()) continue;
			const stamp = `${stat.ino}:${stat.ctimeNs}:${stat.size}`;
			const old = previous.get(file);

			if (old?.stamp === stamp) files.set(file, old);
			else
				files.set(
					file,
					review_source(file, readFileSync(path, 'utf8'), stamp),
				);
		}
	}

	return files;
}

export function siblings(files: Sources, path: string) {
	const children = new Set<string>();
	const prefix = dirname(path) + '/';

	for (const file of files.keys()) {
		if (!file.startsWith(prefix) || file === path) continue;
		const [child, rest] = file.slice(prefix.length).split('/');
		children.add(rest ? child + '/' : child);
	}

	return [...children].sort();
}

// For a proposed symbol, suggest only matches sharing its whole topic.
// A deliberate search can also turn up partial matches and local owners.
export function owners(
	files: Sources,
	topic: string,
	exclude?: string,
) {
	const terms = symbol_terms(topic);
	const matches: { score: number; place: string }[] = [];

	if (exclude && terms.size < 2) return [];

	for (const entry of files.values()) {
		if (entry.file === exclude) continue;

		for (const { name, line, terms: tokens } of entry.names()) {
			const hits = terms.intersection(tokens).size;

			if (!hits || (exclude && hits !== terms.size)) continue;

			matches.push({
				score: hits / (tokens.size + terms.size),
				place: `${entry.file}:${line} ${name}`,
			});
		}
	}

	return matches
		.sort((a, b) => b.score - a.score)
		.slice(0, 12)
		.map((m) => m.place);
}
