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
	if (
		test_file.test(file) ||
		extension_package(file) ||
		/\.(?:json|yaml)$/.test(file)
	)
		return [];

	return top_level_names(file, text).map(({ name, line }) => ({
		name,
		line,
		terms: symbol_terms(name),
	}));
}

function review_source(file: string, text: string, stamp: string) {
	return {
		file,
		text,
		stamp,
		sizes: () => parsed_items(file, () => oversized(file, text)),
		names: parsed_items(file, () => owner_names(file, text)),
	};
}

type Source = ReturnType<typeof review_source>;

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

export function owners(files: Sources, topic: string) {
	const terms = symbol_terms(topic);
	const matches: { score: number; place: string }[] = [];

	const words = topic
		.split(/\s+/)
		.map((word) => word.replace(/^\//, ''));

	for (const entry of files.values()) {
		if (extension_package(entry.file)) {
			const locations = parsed_items(entry.file, () =>
				command_locations(entry, words),
			);

			for (const place of locations)
				matches.push({ score: 1, place });
		}

		for (const { name, line, terms: tokens } of entry.names) {
			const hits = terms.intersection(tokens).size;

			if (!hits) continue;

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
