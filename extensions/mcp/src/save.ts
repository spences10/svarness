import { writeFileSync } from 'node:fs';
import * as v from 'valibot';
import {
	json_object,
	read_mcp_file,
	type McpFiles,
	type McpServer,
} from './config.ts';

// Re-read only the file that supplied the active entry. Never fall back
// to another file if that entry was removed while the session was open.
export function save_mcp_enabled(
	files: McpFiles,
	{ name, source, project_override }: McpServer,
	enabled: boolean,
) {
	const path = project_override ? files.project : files[source];
	const read = read_mcp_file(path);

	if (!read.ok) throw new Error(read.error);

	const { file, text } = read.value;
	const entry = file.mcpServers[name];

	if (!v.is(json_object, entry))
		throw new Error(`No usable entry for ${name} in ${path}.`);

	// A full server defaults to enabled. An override must explicitly
	// turn a disabled user server back on.
	const { enabled: _old, ...rest } = entry;
	file.mcpServers[name] =
		enabled && !project_override ? rest : { ...rest, enabled };

	const indent = /^([ \t]+)\S/m.exec(text)?.[1] ?? '  ';
	writeFileSync(path, JSON.stringify(file, null, indent) + '\n');

	return path;
}
