import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { JsonValue } from '@svarness/core';
import {
	validateMcpServerConfig,
	type McpHttpServerConfig,
	type McpStdioServerConfig,
} from '@earendil-works/pi-mcp';
import * as v from 'valibot';

// Where the two config files are. The project one wins by server name.
export type McpFiles = { user: string; project: string };

export type McpSource = 'user' | 'project';

type Common = {
	name: string;
	source: McpSource;
	enabled: boolean;
	// Per-request timeout in milliseconds, when the entry sets one.
	timeout_ms: number | undefined;
};

export type McpServer = Common &
	(
		| {
				kind: 'stdio';
				command: string;
				args: string[];
				env: Record<string, string>;
				cwd: string;
		  }
		| {
				kind: 'http';
				url: string;
				headers: Record<string, string>;
		  }
	);

export type LoadedMcp = {
	servers: McpServer[];
	// One line per file or entry that was skipped, with the reason.
	problems: string[];
};

type Made<T> = { ok: true; value: T } | { ok: false; error: string };

export const json_value: v.GenericSchema<JsonValue> = v.lazy(() =>
	v.union([
		v.string(),
		v.number(),
		v.boolean(),
		v.null(),
		v.array(json_value),
		v.record(v.string(), json_value),
	]),
);

export const json_object = v.record(v.string(), json_value);

// A file is an object with `mcpServers`; each entry is checked on its own
// so one bad server does not stop the others.
const mcp_file_schema = v.object({
	mcpServers: v.record(v.string(), json_value),
});

type ConfigEnv = Readonly<Record<string, string | undefined>>;

// Replaces ${VAR} with the environment's value. A name that is not set
// is an error, not an empty string.
export function expand_env(
	text: string,
	env: ConfigEnv,
): Made<string> {
	const missing: string[] = [];

	const expanded = text.replace(
		/\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g,
		(_match, name: string) => {
			const value = env[name];

			if (value === undefined) missing.push(name);

			return value ?? '';
		},
	);

	return missing.length > 0
		? { ok: false, error: `\${${missing[0]}} is not set` }
		: { ok: true, value: expanded };
}

function expand_record(
	record: Readonly<Record<string, string>> | undefined,
	env: ConfigEnv,
): Made<Record<string, string>> {
	const out: Record<string, string> = {};

	for (const [key, text] of Object.entries(record ?? {})) {
		const result = expand_env(text, env);

		if (!result.ok)
			return { ok: false, error: `${key}: ${result.error}` };
		out[key] = result.value;
	}

	return { ok: true, value: out };
}

function stdio_server(
	common: Common,
	config: McpStdioServerConfig,
	cwd: string,
	env: ConfigEnv,
): Made<McpServer> {
	const expanded = expand_record(config.env, env);

	if (!expanded.ok)
		return { ok: false, error: `env ${expanded.error}` };

	return {
		ok: true,
		value: {
			...common,
			kind: 'stdio',
			command: config.command,
			args: config.args ?? [],
			env: expanded.value,
			cwd: resolve(cwd, config.cwd ?? '.'),
		},
	};
}

function http_server(
	common: Common,
	config: McpHttpServerConfig,
	env: ConfigEnv,
): Made<McpServer> {
	const expanded = expand_record(config.headers, env);

	if (!expanded.ok)
		return { ok: false, error: `headers ${expanded.error}` };

	return {
		ok: true,
		value: {
			...common,
			kind: 'http',
			url: config.url,
			headers: expanded.value,
		},
	};
}

// One entry as a server, or why it is not usable.
function server_of(
	name: string,
	raw: JsonValue,
	source: McpSource,
	cwd: string,
	env: ConfigEnv,
): Made<McpServer> {
	const checked = validateMcpServerConfig(name, raw);

	if (checked.kind === 'invalid')
		return { ok: false, error: checked.error };

	if (checked.kind === 'http' && checked.config.oauth !== undefined)
		return { ok: false, error: 'oauth is not supported yet' };
	const { timeout } = checked.config;

	const common: Common = {
		name,
		source,
		enabled: checked.config.enabled !== false,
		timeout_ms: timeout === undefined ? undefined : timeout * 1000,
	};

	return checked.kind === 'stdio'
		? stdio_server(common, checked.config, cwd, env)
		: http_server(common, checked.config, env);
}

// The entries of one file, or why it could not be read. A missing file has
// no entries and is not a problem.
function read_entries(path: string): Made<Record<string, JsonValue>> {
	let text: string;

	try {
		text = readFileSync(path, 'utf8');
	} catch (error) {
		return error instanceof Error &&
			'code' in error &&
			error.code === 'ENOENT'
			? { ok: true, value: {} }
			: {
					ok: false,
					error: `${path}: ${error instanceof Error ? error.message : String(error)}`,
				};
	}

	let json: JsonValue;

	try {
		json = JSON.parse(text);
	} catch (error) {
		return {
			ok: false,
			error: `${path}: ${error instanceof Error ? error.message : String(error)}`,
		};
	}

	const parsed = v.safeParse(mcp_file_schema, json);

	return parsed.success
		? { ok: true, value: parsed.output.mcpServers }
		: {
				ok: false,
				error: `${path}: expected an object with "mcpServers"`,
			};
}

// Reads the user and project files. A project entry replaces the user
// entry of the same name; bad entries and files are listed in `problems`
// and skipped.
export function load_mcp(
	files: McpFiles,
	cwd: string,
	env: ConfigEnv = process.env,
): LoadedMcp {
	const servers = new Map<string, McpServer>();
	const problems: string[] = [];

	for (const source of ['user', 'project'] as const) {
		const entries = read_entries(files[source]);

		if (!entries.ok) {
			problems.push(entries.error);
			continue;
		}

		for (const [name, raw] of Object.entries(entries.value)) {
			const made = server_of(name, raw, source, cwd, env);

			if (made.ok) servers.set(name, made.value);
			else {
				// A bad project entry does not leave the user's entry of that name running.
				servers.delete(name);
				problems.push(`${files[source]}: "${name}": ${made.error}`);
			}
		}
	}

	return { servers: [...servers.values()], problems };
}
