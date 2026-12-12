import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import type { JsonValue } from '@svarness/core';
import {
	validateMcpServerConfig,
	type McpHttpServerConfig,
	type McpStdioServerConfig,
} from '@earendil-works/pi-mcp';
import type { McpOAuthSettings } from '@earendil-works/pi-mcp/oauth';
import * as v from 'valibot';
import { exposure_fields, type Exposures } from './exposure.ts';

// Where the two config files are. The project one wins by server name.
export type McpFiles = { user: string; project: string };

export type McpSource = 'user' | 'project';

type Common = {
	name: string;
	// Where the server is defined. A project override keeps the user source.
	source: McpSource;
	// The accepted entry that decides enabled and may depend on trust.
	entry: { path: string; override: boolean; requires_trust: boolean };
	enabled: boolean;
	// Per-request timeout in milliseconds, when the entry sets one.
	timeout_ms: number | undefined;
	// What the server offers, in a sentence, when the entry says.
	description: string | undefined;
	// How the model reaches its tools.
	exposures: Exposures;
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
				// How to sign in when the server asks; undefined when the
				// headers set Authorization themselves.
				oauth: McpOAuthSettings | undefined;
		  }
	);

export type LoadedMcp = {
	servers: McpServer[];
	// One line per file or entry that was skipped, with the reason.
	problems: string[];
	// Project entries skipped because the folder is not trusted.
	untrusted: string[];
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
const mcp_file_schema = v.looseObject({ mcpServers: json_object });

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

const has_authorization = (headers: Record<string, string>) =>
	Object.keys(headers).some(
		(key) => key.toLowerCase() === 'authorization',
	);

// The `oauth` settings as pi-mcp takes them: `${VAR}` in clientSecret
// expanded, the metadata URL parsed.
function oauth_settings(
	config: McpHttpServerConfig,
	env: ConfigEnv,
): Made<McpOAuthSettings> {
	const {
		clientSecret: client_secret,
		authServerMetadataUrl: metadata_url,
		...rest
	} = config.oauth ?? {};

	const settings: McpOAuthSettings = rest;

	if (client_secret !== undefined) {
		const secret = expand_env(client_secret, env);

		if (!secret.ok)
			return {
				ok: false,
				error: `oauth.clientSecret: ${secret.error}`,
			};
		settings.clientSecret = secret.value;
	}

	if (metadata_url !== undefined) {
		if (!URL.canParse(metadata_url))
			return {
				ok: false,
				error: 'oauth.authServerMetadataUrl is not a URL',
			};
		settings.authServerMetadataUrl = new URL(metadata_url);
	}

	return { ok: true, value: settings };
}

function http_server(
	common: Common,
	config: McpHttpServerConfig,
	env: ConfigEnv,
): Made<McpServer> {
	const expanded = expand_record(config.headers, env);

	if (!expanded.ok)
		return { ok: false, error: `headers ${expanded.error}` };
	const headers = expanded.value;

	if (has_authorization(headers) && config.oauth !== undefined)
		return {
			ok: false,
			error: 'set either an Authorization header or oauth, not both',
		};
	const oauth = oauth_settings(config, env);

	if (!oauth.ok) return oauth;

	return {
		ok: true,
		value: {
			...common,
			kind: 'http',
			url: config.url,
			headers,
			oauth: has_authorization(headers) ? undefined : oauth.value,
		},
	};
}

// One entry as a server, or why it is not usable.
function server_of(
	name: string,
	raw: JsonValue,
	source: McpSource,
	path: string,
	cwd: string,
	env: ConfigEnv,
): Made<McpServer> {
	const checked = validateMcpServerConfig(name, raw);

	if (checked.kind === 'invalid')
		return { ok: false, error: checked.error };
	const { timeout, description } = checked.config;
	const exposures = v.safeParse(exposure_fields, checked.config);

	if (!exposures.success)
		return { ok: false, error: issue_text(exposures.issues[0]) };

	const common: Common = {
		name,
		source,
		entry: {
			path,
			override: false,
			requires_trust: source === 'project',
		},
		enabled: checked.config.enabled !== false,
		timeout_ms: timeout === undefined ? undefined : timeout * 1000,
		description,
		exposures: exposures.output,
	};

	return checked.kind === 'stdio'
		? stdio_server(common, checked.config, cwd, env)
		: http_server(common, checked.config, env);
}

// The entries of one file, or why it could not be read. A missing file has
// no entries and is not a problem.
export function read_mcp_file(path: string): Made<{
	text: string;
	file: v.InferOutput<typeof mcp_file_schema>;
}> {
	let text: string;

	try {
		text = readFileSync(path, 'utf8');
	} catch (error) {
		return error instanceof Error &&
			'code' in error &&
			error.code === 'ENOENT'
			? { ok: true, value: { text: '', file: { mcpServers: {} } } }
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
		? { ok: true, value: { text, file: parsed.output } }
		: {
				ok: false,
				error: `${path}: expected an object with "mcpServers"`,
			};
}

// What a project entry may set on a user server. Nothing here changes what
// runs or where it connects.
const override_fields = {
	enabled: v.optional(v.boolean()),
	timeout: v.optional(v.pipe(v.number(), v.gtValue(0))),
};

const override_schema = v.strictObject(override_fields);

// What a project entry may also set on a user server once the folder is
// trusted.
const trusted_override_schema = v.strictObject({
	...override_fields,
	exposure: v.optional(v.unknown()),
	toolExposure: v.optional(v.unknown()),
});

const issue_text = (issue: v.BaseIssue<unknown>) =>
	`${v.getDotPath(issue) ?? 'entry'}: ${issue.message}`;

const project_trust =
	'this folder is not trusted to add servers (/trust, docs/trust.md)';

// A project entry applied to the user's server of that name.
function override_of(
	user: McpServer | undefined,
	raw: JsonValue,
	path: string,
	trusted: boolean,
): Made<McpServer> {
	if (!user) return { ok: false, error: project_trust };

	const parsed = v.safeParse(trusted_override_schema, raw);
	const requires_trust = !v.is(override_schema, raw);

	if (!parsed.success || (!trusted && requires_trust))
		return {
			ok: false,
			error: `a project entry may only set enabled and timeout; ${project_trust}`,
		};
	const { enabled, timeout } = parsed.output;
	const exposures = exposures_over(user, parsed.output);

	if (!exposures.ok) return exposures;

	return {
		ok: true,
		value: {
			...user,
			entry: { path, override: true, requires_trust },
			enabled: enabled ?? user.enabled,
			timeout_ms:
				timeout === undefined ? user.timeout_ms : timeout * 1000,
			exposures: exposures.value,
		},
	};
}

// The user server's exposures with those a trusted project entry sets on
// top.
function exposures_over(
	user: McpServer,
	entry: v.InferOutput<typeof trusted_override_schema>,
): Made<Exposures> {
	const parsed = v.safeParse(exposure_fields, entry);

	if (!parsed.success)
		return { ok: false, error: issue_text(parsed.issues[0]) };

	return {
		ok: true,
		value: {
			exposure:
				entry.exposure === undefined
					? user.exposures.exposure
					: parsed.output.exposure,
			tool_exposure:
				entry.toolExposure === undefined
					? user.exposures.tool_exposure
					: parsed.output.tool_exposure,
		},
	};
}

// Reads the user and project files. The user file defines the servers. A
// project entry may set `enabled` and `timeout` on one of them; once the
// folder is trusted it may also add a server or replace one by name. Bad
// entries and files are listed in `problems` and skipped, and a skipped
// project entry leaves the user's server as it was.
export function load_mcp(
	files: McpFiles,
	cwd: string,
	env: ConfigEnv = process.env,
	trusted = false,
): LoadedMcp {
	const servers = new Map<string, McpServer>();
	const problems: string[] = [];
	const untrusted: string[] = [];

	for (const source of ['user', 'project'] as const) {
		const path = files[source];
		const read = read_mcp_file(path);

		if (!read.ok) {
			problems.push(read.error);
			continue;
		}

		for (const [name, raw] of Object.entries(
			read.value.file.mcpServers,
		)) {
			const user = servers.get(name);

			const override =
				source === 'project' &&
				(!trusted || (!!user && v.is(trusted_override_schema, raw)));

			const made = override
				? override_of(user, raw, path, trusted)
				: server_of(name, raw, source, path, cwd, env);

			if (made.ok) servers.set(name, made.value);
			else {
				problems.push(`${path}: "${name}": ${made.error}`);

				if (override && !trusted) untrusted.push(name);
			}
		}
	}

	return { servers: [...servers.values()], problems, untrusted };
}
