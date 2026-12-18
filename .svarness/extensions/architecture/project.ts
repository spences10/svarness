import { lstatSync, readFileSync } from 'node:fs';
import { dirname, relative, resolve } from 'node:path';
import ts from 'typescript6';
import { top_level_names } from '../../../tools/checks/declarations.ts';
import {
	boundary_files,
	boundary_path,
	extension_package,
	test_file,
} from '../../../tools/checks/files.ts';
import { vendored_paths } from '../../../tools/checks/policy.ts';
import { oversized } from '../../../tools/checks/size.ts';
import {
	line_of,
	script_regions,
} from '../../../tools/checks/source.ts';
import { test_windows } from '../../../tools/checks/test-copies.ts';

export function project_path(root: string, path: string) {
	const file = relative(root, resolve(root, path));

	if (
		boundary_path(file) &&
		!vendored_paths.some((p) => file.startsWith(p))
	)
		return file;
}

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

	return script_regions(file, text).flatMap(({ start, parsed }) => {
		const offset = text.slice(0, start).split('\n').length - 1;

		return test_windows(`${file}.ts`, parsed.text).map(
			({ key, line }) => ({ key, line: offset + line }),
		);
	});
}

export function review_source(
	file: string,
	text: string,
	stamp?: string,
) {
	const extension = extension_package(file);
	const config = /\.(?:json|yaml)$/.test(file);

	let names: ReturnType<typeof owner_names> | undefined;
	let windows: ReturnType<typeof copies> | undefined;

	return {
		file,
		text,
		stamp,
		sizes: () => parsed_items(file, () => oversized(file, text)),
		names: () =>
			(names ??=
				extension || config
					? []
					: parsed_items(file, () => owner_names(file, text))),
		windows: () =>
			(windows ??=
				config || (extension && test_file.test(file))
					? []
					: parsed_items(file, () => copies(file, text))),
	};
}

export type Source = ReturnType<typeof review_source>;

export type Sources = Map<string, Source>;

export function project_snapshot(
	root: string,
	previous: Sources,
): Sources {
	const files: Sources = new Map();

	for (const file of boundary_files(root)) {
		if (!project_path(root, file)) continue;
		const path = resolve(root, file);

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

// Only direct literal registrations identify a command here. Do not infer
// ownership from package names, tool prefixes or computed registrations.
function command_locations({ file, text }: Source, words: string[]) {
	if (test_file.test(file) || !text.includes('register_command'))
		return [];
	const locations: string[] = [];

	for (const region of script_regions(file, text)) {
		function visit(node: ts.Node) {
			ts.forEachChild(node, visit);

			if (
				!ts.isPropertyAssignment(node) ||
				node.name.getText() !== 'name'
			)
				return;
			const call = node.parent.parent;
			const name = node.initializer;

			if (
				ts.isStringLiteralLike(name) &&
				words.includes(name.text) &&
				ts.isCallExpression(call) &&
				call.arguments[0] === node.parent &&
				ts.isPropertyAccessExpression(call.expression) &&
				call.expression.name.text === 'register_command'
			)
				locations.push(
					`${file}:${line_of(text, region, call)} registers /${name.text}`,
				);
		}

		visit(region.parsed);
	}

	return locations;
}

export function owners(
	files: Sources,
	topic: string,
	exclude?: string,
) {
	const terms = symbol_terms(topic);
	const matches: { score: number; place: string }[] = [];

	if (exclude && terms.size < 2) return [];

	const words = topic
		.split(/\s+/)
		.map((word) => word.replace(/^\//, ''));

	for (const entry of files.values()) {
		if (entry.file === exclude) continue;

		if (!exclude && extension_package(entry.file)) {
			const locations = parsed_items(entry.file, () =>
				command_locations(entry, words),
			);

			for (const place of locations)
				matches.push({ score: 1, place });
		}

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
