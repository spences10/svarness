import { basename, dirname } from 'node:path';
import { docs_tool_name } from './tools/docs.ts';

/**
 * The user's own extensions as the model is told of them: where they load
 * from, which loaded and which did not. The terminal app knows these; the
 * agent context carries them here (docs/extensions.md).
 */
export type ExtensionsInfo = {
	folders: { path: string; scope: 'user' | 'project' }[];
	loaded: string[];
	failed: { file: string; error: string }[];
};

// An extension's name: its file, or its folder when the file is an index.
function extension_name(file: string) {
	const name = basename(file).replace(/\.(ts|mts|js|mjs)$/, '');

	return name === 'index' ? basename(dirname(file)) : name;
}

/**
 * The prompt section on the user's extensions. Empty when the model
 * cannot change files, since then there is nothing to tell it to do.
 */
export function extensions_text(
	info: ExtensionsInfo | undefined,
	options: { docs: boolean },
) {
	if (!info) return '';
	const { folders, loaded, failed } = info;

	const list = [
		...loaded.map((file) => `${extension_name(file)} (${file})`),
		...failed.map(
			({ file, error }) =>
				`${extension_name(file)} (${file}) failed to load: ${error}`,
		),
	];

	return [
		'The user can write extensions of their own: files that block or change tool calls, add tools, or register personal themes for /theme. They load from ' +
			folders
				.map(
					({ path, scope }) =>
						`${path} (${scope === 'user' ? 'every project' : 'this project'})`,
				)
				.join(' and ') +
			'.',
		list.length
			? `Extensions now: ${list.join('; ')}.`
			: 'No extension is loaded now.',
		options.docs
			? `For the API read the page "extensions" with ${docs_tool_name}; do not guess it.`
			: '',
		'When the user asks to fix or amend an extension (a guardrail, a coding preference), change its file with edit_file or write_file. The user applies it with /reload, and you are told if the edited file does not load. When a tool call is blocked by an extension and the user did not ask to lift that rule, say which extension blocked it and ask; do not edit the extension to get past it.',
	]
		.filter(Boolean)
		.join(' ');
}
