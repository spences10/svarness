// How the model reaches a server's tools: the entry's `exposure` and
// `toolExposure`, as in Pi's mcp.json (docs/mcp.md).
import type { ExtraTool } from '@svarness/domain';
import * as v from 'valibot';

export type McpExposure =
	| 'direct'
	| 'codemode'
	| 'deferred'
	| 'hidden';

// What an entry without `exposure` gets. Pi's default is codemode.
export const default_exposure: McpExposure = 'direct';

// `codemode-deferred` is Pi's alias for codemode.
const exposure_schema = v.pipe(
	v.picklist([
		'direct',
		'codemode',
		'deferred',
		'hidden',
		'codemode-deferred',
	]),
	v.transform((value): McpExposure =>
		value === 'codemode-deferred' ? 'codemode' : value,
	),
);

export type Exposures = {
	exposure: McpExposure;
	tool_exposure: Readonly<Record<string, McpExposure>>;
};

// The two fields of a server entry.
export const exposure_fields = v.pipe(
	v.object({
		exposure: v.optional(exposure_schema, default_exposure),
		toolExposure: v.optional(
			v.record(v.string(), exposure_schema),
			{},
		),
	}),
	v.transform((fields): Exposures => ({
		exposure: fields.exposure,
		tool_exposure: fields.toolExposure,
	})),
);

const pattern = (key: string) =>
	new RegExp(
		`^${key
			.split('*')
			.map((part) => part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'))
			.join('.*')}$`,
	);

// The exposure of one tool, by its name on the server: its own entry in
// `toolExposure`, else the first `*` pattern there that matches it, else
// the server's.
export function tool_exposure(
	{ exposure, tool_exposure }: Exposures,
	tool: string,
): McpExposure {
	const exact = tool_exposure[tool];

	if (exact) return exact;

	for (const [key, value] of Object.entries(tool_exposure))
		if (key.includes('*') && pattern(key).test(tool)) return value;

	return exposure;
}

// The tool as the model reaches it: declared and callable from codemode
// (direct), or callable from codemode only (codemode, deferred). Either way
// it carries its server's `group`, which the system prompt lists once.
// Undefined when hidden.
export function exposed(
	tool: ExtraTool,
	exposure: McpExposure,
	group?: { name: string; summary: string },
): ExtraTool | undefined {
	if (exposure === 'hidden') return undefined;

	return exposure === 'direct'
		? { ...tool, codemode: 'also', ...(group && { group }) }
		: { ...tool, codemode: 'only', ...(group && { group }) };
}

// The widest of some exposures: direct, then codemode or deferred, then
// hidden. The resource tools serve every server that offers resources, so
// they are reached the widest way any of those servers is, as in Pi.
export function widest(
	exposures: readonly McpExposure[],
): McpExposure {
	if (exposures.includes('direct')) return 'direct';

	return exposures.some((e) => e === 'codemode' || e === 'deferred')
		? 'codemode'
		: 'hidden';
}
