import type { Tool, ToolCall } from '@earendil-works/pi-ai';
import {
	existsSync,
	readdirSync,
	readFileSync,
	realpathSync,
} from 'node:fs';
import { join, sep } from 'node:path';
import { tool_result } from './workspace.ts';

export const docs_tool_name = 'svarness_docs';

const page_pattern = /^[a-z0-9][a-z0-9-]{0,63}$/;
const page_limit = 32_768;

const extension_reference = {
	page: 'extension-api',
	title: 'Extension API',
	description:
		'Public TypeScript declarations for this version of svarness.',
};

// The launcher ships the public declarations beside main.js. In a source
// run, read the same two files build.ts copies, never paths from a caller.
function extension_declarations() {
	const here = import.meta.dirname;
	const source = join(here, '../../../domain/src');

	const files = existsSync(join(here, 'extension.d.ts'))
		? [
				join(here, 'extension.d.ts'),
				join(here, 'extension-sandbox.d.ts'),
			]
		: [
				join(source, 'extension-api.ts'),
				join(source, 'extension-sandbox.ts'),
			];

	return files
		.map(
			(file) =>
				'```ts\n' + readFileSync(file, 'utf8').trimEnd() + '\n```',
		)
		.join('\n\n');
}

// The bundled build copies docs/ next to main.js (dist/docs); from source the
// pages are the repository's docs/. Never the user's workspace.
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

// Front matter is `key: value` lines between `---` fences. The formatter may
// wrap a long value onto indented lines.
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

export function list_docs(dir: string) {
	const pages: {
		page: string;
		title: string;
		description: string;
	}[] = [];

	for (const file of readdirSync(dir).sort()) {
		if (!file.endsWith('.md')) continue;
		const page = file.slice(0, -3);

		if (!page_pattern.test(page)) continue;

		const { fields } = front_matter(
			readFileSync(join(dir, file), 'utf8'),
		);

		// Pages without a description are contributor notes, not user docs.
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

// Returns the page text, or undefined for any name that is not a listed page.
export function read_doc(dir: string, page: string) {
	if (page === extension_reference.page && dir === bundled_docs_dir())
		return extension_declarations();

	if (!page_pattern.test(page)) return undefined;

	if (!list_docs(dir).some((p) => p.page === page)) return undefined;
	const file = join(dir, `${page}.md`);
	// A symlink must not lead out of the docs directory.
	const root = realpathSync(dir) + sep;

	if (!realpathSync(file).startsWith(root)) return undefined;
	const text = front_matter(readFileSync(file, 'utf8')).body;

	return text.length > page_limit
		? text.slice(0, page_limit) + '\n[truncated]'
		: text;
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
		typeof args.page !== 'string' ||
		args.page.length > 128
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
		const pages = list_docs(dir);

		if (!page)
			return tool_result(
				call,
				pages
					.map((p) => `${p.page} · ${p.title}: ${p.description}`)
					.join('\n'),
				false,
			);
		const text = read_doc(dir, page);

		return text === undefined
			? tool_result(
					call,
					`No docs page "${args.page.slice(0, 64)}". Pages: ${pages.map((p) => p.page).join(', ')}.`,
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
