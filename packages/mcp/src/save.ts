import { writeFileSync } from 'node:fs';
import * as v from 'valibot';
import {
	json_object,
	read_mcp_file,
	type McpServer,
} from './config.ts';

// Re-read only the accepted entry's file, keeping other edits and its
// indentation. A missing entry is not permission to edit the other file.
export function save_mcp_enabled(
	server: McpServer,
	enabled: boolean,
) {
	const { name } = server;
	const { path, override } = server.entry;
	const read = read_mcp_file(path);

	if (!read.ok) throw new Error(read.error);
	const { text, file } = read.value;
	const entry = file.mcpServers[name];

	if (!v.is(json_object, entry))
		throw new Error(`${path}: no entry for MCP server ${name}.`);

	// On is the default for a full entry. An override needs an explicit
	// true to turn on a server disabled in the user file.
	const { enabled: _old, ...rest } = entry;
	file.mcpServers[name] =
		enabled && !override ? rest : { ...rest, enabled };
	const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';

	writeFileSync(path, JSON.stringify(file, null, indent) + '\n');

	return path;
}
