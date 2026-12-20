import type { ToolCall } from '@earendil-works/pi-ai';
import { parse_doc } from '@svarness/rules';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { define_tool } from './definition.ts';
import { invalid_args, tool_result } from './result.ts';

export const docs_tool_name = 'svarness_docs';

const extension_reference = {
	page: 'harness-api',
	title: 'Harness API',
	description:
		'Public TypeScript declarations for this version of svarness.',
};

function extension_declarations() {
	const here = import.meta.dirname;
	const built = existsSync(join(here, 'extension.d.ts'));
	const root = built ? here : join(here, '../../../domain/src');
	const suffix = built ? '.d.ts' : '.ts';

	const files = new Set([
		join(root, 'harness-api', 'index' + suffix),
	]);

	const declarations: string[] = [];

	for (const file of files) {
		const code = readFileSync(file, 'utf8').trimEnd();

		for (const [, dependency] of code.matchAll(
			/from ['"](\.{1,2}\/[\w./-]+)\.js['"]/g,
		))
			files.add(join(dirname(file), dependency + suffix));

		declarations.push('```ts\n' + code + '\n```');
	}

	return declarations.join('\n\n');
}

export function bundled_docs_dir(
	here: string = import.meta.dirname,
): string | undefined {
	return [join(here, 'docs'), join(here, '../../../../docs')].find(
		(dir) => existsSync(join(dir, 'commands.md')),
	);
}

export const docs_tools = [
	define_tool(
		docs_tool_name,
		"Read svarness's own user docs (commands, keys, widgets, views, settings and more). Pass an empty page to list the pages with a one-line description, or a page name to read it.",
		{
			page: {
				type: 'string',
				description:
					'Page name from the list, such as "widgets". Empty string lists all pages.',
			},
		},
		['page'],
	),
];

function doc_files(dir: string) {
	return readdirSync(dir, { withFileTypes: true })
		.filter((item) => item.isFile() && item.name.endsWith('.md'))
		.map((item) => item.name);
}

export function list_docs(dir: string) {
	const pages: {
		page: string;
		title: string;
		description: string;
	}[] = [];

	for (const file of doc_files(dir).sort()) {
		const page = file.slice(0, -3);

		const { title, description } = parse_doc(
			readFileSync(join(dir, file), 'utf8'),
		);

		if (description)
			pages.push({ page, title: title ?? page, description });
	}

	if (dir === bundled_docs_dir()) pages.push(extension_reference);

	return pages;
}

export function read_doc(dir: string, page: string) {
	if (page === extension_reference.page && dir === bundled_docs_dir())
		return extension_declarations();

	const file = `${page}.md`;

	if (doc_files(dir).includes(file))
		return parse_doc(readFileSync(join(dir, file), 'utf8')).body;
}

export function run_docs(
	call: ToolCall,
	dir: string | undefined,
	on_tool?: (name: string) => void,
) {
	const args = call.arguments;

	if (
		call.argumentsError !== undefined ||
		!args ||
		Object.keys(args).length !== 1 ||
		typeof args.page !== 'string'
	)
		return invalid_args(call, 'expected { page: string }');

	if (!dir)
		return tool_result(
			call,
			'The svarness docs are not installed.',
			true,
		);
	on_tool?.(call.name);

	try {
		const page = args.page.trim().replace(/\.md$/, '');

		if (!page)
			return tool_result(
				call,
				list_docs(dir)
					.map((p) => `${p.page} · ${p.title}: ${p.description}`)
					.join('\n'),
			);
		const text = read_doc(dir, page);

		return text === undefined
			? tool_result(
					call,
					`No docs page "${args.page.slice(0, 64)}". Pages: ${list_docs(
						dir,
					)
						.map((p) => p.page)
						.join(', ')}.`,
					true,
				)
			: tool_result(call, text);
	} catch {
		return tool_result(
			call,
			'Could not read the svarness docs.',
			true,
		);
	}
}
