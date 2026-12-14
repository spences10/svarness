// The tools the model calls: diagnostics, hover, definitions, references and
// document symbols.
import type {
	ExtraTool,
	ExtraToolResult,
	JsonObject,
} from '@svarness/domain';
import * as v from 'valibot';
import {
	check_files,
	default_wait_ms,
	summarize,
} from './diagnostics.ts';
import type { LspClientLike } from './client.ts';
import {
	format_hover,
	format_locations,
	format_symbols,
} from './format.ts';
import type { LspSession } from './session.ts';

const max_files = 50;
const max_wait_ms = 30_000;

const file = v.pipe(v.string(), v.minLength(1));
const index = v.pipe(v.number(), v.integer(), v.minValue(0));

const at_schema = v.object({ file, line: index, character: index });

const diagnostics_schema = v.object({
	files: v.pipe(
		v.array(file),
		v.minLength(1),
		v.maxLength(max_files),
	),
	wait_ms: v.optional(
		v.pipe(v.number(), v.minValue(0), v.maxValue(max_wait_ms)),
	),
});

const references_schema = v.object({
	...at_schema.entries,
	include_declaration: v.optional(v.boolean(), true),
});

const symbols_schema = v.object({ file });

const position_properties = {
	file: {
		type: 'string',
		description: 'Path in the workspace, relative or absolute.',
	},
	line: { type: 'integer', description: 'Zero-based line.' },
	character: { type: 'integer', description: 'Zero-based column.' },
} as const;

const fail = (text: string): ExtraToolResult => ({
	text,
	is_error: true,
});

// Runs `act` against the file's server, or says why it cannot.
async function with_file(
	session: LspSession,
	path: string,
	act: (
		client: LspClientLike,
		uri: string,
		path: string,
	) => Promise<string>,
): Promise<ExtraToolResult> {
	const used = await session.use(path, act);

	return used.ok ? { text: used.value } : fail(used.message);
}

const tool = <S extends v.GenericSchema>(
	definition: Pick<ExtraTool, 'name' | 'description' | 'parameters'>,
	schema: S,
	run: (
		args: v.InferOutput<S>,
		signal: AbortSignal,
	) => Promise<ExtraToolResult>,
): ExtraTool => ({
	...definition,
	async run(args: JsonObject, signal) {
		const parsed = v.safeParse(schema, args);

		return parsed.success
			? run(parsed.output, signal)
			: fail(
					`Invalid ${definition.name} arguments: ${v.summarize(parsed.issues)}`,
				);
	},
});

export const lsp_tools = (session: LspSession): ExtraTool[] => [
	diagnostics_tool(session),
	...navigation_tools(session),
];

const diagnostics_tool = (session: LspSession) =>
	tool(
		{
			name: 'lsp_diagnostics',
			description:
				'Language server diagnostics (errors, warnings) for one or more files. "no diagnostics" means the server sent an empty list for the current text. "validation incomplete" means nothing arrived in time and is not a pass.',
			parameters: {
				type: 'object',
				properties: {
					files: {
						type: 'array',
						items: { type: 'string' },
						minItems: 1,
						maxItems: max_files,
						description: 'Files to check, relative or absolute.',
					},
					wait_ms: {
						type: 'integer',
						description: `Most ms to wait per file. Default ${default_wait_ms}.`,
					},
				},
				required: ['files'],
			},
		},
		diagnostics_schema,
		async ({ files, wait_ms }, signal) => {
			const checks = await check_files(
				session,
				files,
				wait_ms,
				signal,
			);

			return {
				text: summarize(checks),
				is_error: checks.every((c) => c.status === 'failed'),
			};
		},
	);

const at_parameters = {
	type: 'object',
	properties: position_properties,
	required: ['file', 'line', 'character'],
} as const;

function navigation_tools(session: LspSession): ExtraTool[] {
	return [
		tool(
			{
				name: 'lsp_hover',
				description:
					'Type and documentation of the symbol at a position, from the language server.',
				parameters: at_parameters,
			},
			at_schema,
			({ file, line, character }) =>
				with_file(session, file, async (client, uri) =>
					format_hover(await client.hover(uri, { line, character })),
				),
		),
		tool(
			{
				name: 'lsp_definition',
				description:
					'Where the symbol at a position is defined, as path:line:column.',
				parameters: at_parameters,
			},
			at_schema,
			({ file, line, character }) =>
				with_file(session, file, async (client, uri) =>
					format_locations(
						await client.definition(uri, { line, character }),
						'No definition found.',
					),
				),
		),
		tool(
			{
				name: 'lsp_references',
				description:
					'Where the symbol at a position is used, as path:line:column.',
				parameters: {
					...at_parameters,
					properties: {
						...position_properties,
						include_declaration: {
							type: 'boolean',
							description: 'Include the declaration. Default true.',
						},
					},
				},
			},
			references_schema,
			({ file, line, character, include_declaration }) =>
				with_file(session, file, async (client, uri) =>
					format_locations(
						await client.references(
							uri,
							{ line, character },
							include_declaration,
						),
						'No references found.',
					),
				),
		),
		tool(
			{
				name: 'lsp_document_symbols',
				description:
					'The functions, classes and variables of a file, from the language server.',
				parameters: {
					type: 'object',
					properties: { file: position_properties.file },
					required: ['file'],
				},
			},
			symbols_schema,
			({ file }) =>
				with_file(session, file, async (client, uri, path) =>
					format_symbols(path, await client.document_symbols(uri)),
				),
		),
	];
}
