import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tool_result } from './workspace.ts';

export const docs_tool_name = 'svarness_docs';

const extension_reference = {
	page: 'extension-api',
	title: 'Extension API',
	description:
		'Public TypeScript declarations for this version of svarness.',
};

function extension_declarations() {
	const here = import.meta.dirname;
	const source = join(here, '../../../domain/src');

	const built = existsSync(join(here, 'extension.d.ts'));
	const files = new Set(['extension-api']);
	const declarations: string[] = [];

	for (const name of files) {
		const file = built
			? join(here, name + '.d.ts')
			: join(source, name + '.ts');

		const code = readFileSync(file, 'utf8').trimEnd();

		for (const [, dependency] of code.matchAll(
			/from ['"]\.\/([\w-]+)\.js['"]/g,
		))
			files.add(dependency);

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

export const docs_tools: Tool[] = [
	{
		name: docs_tool_name,
		description:
			"Read svarness's own user docs (commands, keys, widgets, views, settings and more). Pass an empty page to list the pages with a one-line description, or a page name to read it.",
		parameters: {
			type: 'object',
			properties: {
				page: {
					type: 'string',
					description:
						'Page name from the list, such as "widgets". Empty string lists all pages.',
				},
			},
			required: ['page'],
			additionalProperties: false,
		},
		constrainedSampling: { type: 'json_schema', strict: 'prefer' },
	},
];

function front_matter(text: string) {
	const match = /^---\n([\s\S]*?)\n---\n?/.exec(text);
	const fields: Record<string, string> = {};
	let key = '';

	for (const line of match?.[1].split('\n') ?? []) {
		const at = line.indexOf(':');

		if (/^\s/.test(line) && key) fields[key] += ' ' + line.trim();
		else if (at > 0) {
			key = line.slice(0, at).trim();
			fields[key] = line.slice(at + 1).trim();
		}
	}

	for (const k of Object.keys(fields))
		fields[k] = fields[k].replace(/^(['"])(.*)\1$/, '$2').trim();

	return { fields, body: match ? text.slice(match[0].length) : text };
}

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

		const { fields } = front_matter(
			readFileSync(join(dir, file), 'utf8'),
		);

		if (fields.description)
			pages.push({
				page,
				title: fields.title ?? page,
				description: fields.description,
			});
	}

	if (dir === bundled_docs_dir()) pages.push(extension_reference);

	return pages;
}

export function read_doc(dir: string, page: string) {
	if (page === extension_reference.page && dir === bundled_docs_dir())
		return extension_declarations();

	const file = `${page}.md`;

	if (doc_files(dir).includes(file))
		return front_matter(readFileSync(join(dir, file), 'utf8')).body;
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
		return tool_result(
			call,
			'Invalid svarness_docs arguments: expected { page: string }.',
			true,
		);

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
				false,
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
			: tool_result(call, text, false);
	} catch {
		return tool_result(
			call,
			'Could not read the svarness docs.',
			true,
		);
	}
}
