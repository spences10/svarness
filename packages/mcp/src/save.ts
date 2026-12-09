// Turning a server on or off in the config file that decides it, as Pi's
// /mcp does (its updateMcpServerConfig, which pi-coding-agent does not
// export): other content is kept and the file keeps its indentation.
import { isMcpServerOverride } from '@earendil-works/pi-mcp';
import { readFileSync, writeFileSync } from 'node:fs';
import * as v from 'valibot';
import { json_object, type McpFiles } from './config.ts';

const mcp_file = v.looseObject({
	mcpServers: v.record(v.string(), json_object),
});

// The text and parsed content of a file, or undefined when it is missing
// or not an mcp.json.
function read_mcp_file(path: string) {
	try {
		const text = readFileSync(path, 'utf8');
		const parsed = v.safeParse(mcp_file, JSON.parse(text));

		return parsed.success ? { text, file: parsed.output } : undefined;
	} catch {
		return undefined;
	}
}

// Sets `enabled` on `name` in the project file when it has an entry for
// it (its value wins), otherwise in the user file, and returns that
// file's path. On is the default, so a full entry loses the key; an
// override (only enabled, timeout and the like) keeps it, as it replaces
// the user's value. Throws when neither file has the server.
export function save_mcp_enabled(
	files: McpFiles,
	name: string,
	enabled: boolean,
) {
	for (const path of [files.project, files.user]) {
		const read = read_mcp_file(path);
		const entry = read?.file.mcpServers[name];

		if (!read || !entry) continue;

		const { enabled: _old, ...rest } = entry;

		const next = {
			...read.file,
			mcpServers: {
				...read.file.mcpServers,
				[name]:
					enabled && !isMcpServerOverride(entry)
						? rest
						: { ...rest, enabled },
			},
		};

		const indent = /^([ \t]+)\S/m.exec(read.text)?.[1] ?? '  ';

		writeFileSync(path, JSON.stringify(next, null, indent) + '\n');

		return path;
	}

	throw new Error(`No mcp.json has a server named ${name}.`);
}
