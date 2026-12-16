import { basename, dirname } from 'node:path';
import { docs_tool_name } from './tools/docs.ts';

/**
 * The user's own extensions as the model is told of them: where they load
 * from, which loaded and which did not. The terminal app knows these; the
 * agent context carries them here (docs/custom-extensions.md).
 */
export type ExtensionsInfo = {
	folders: { path: string; scope: 'user' | 'project' }[];
	loaded: string[];
	skill_dirs?: string[];
	failed: { file: string; error: string }[];
};

// An extension's name: its file, or its folder when the file is an index.
function extension_name(file: string) {
	const name = basename(file).replace(/\.(ts|mts|js|mjs|cjs)$/, '');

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
		'Extensions handle keys, drafts, tools, hooks, sandbox providers, settings, themes, skills (api.register_skills) and commands (api.register_command). Prompt with ctx.ui.select, ctx.ui.input, ctx.ui.secret, ctx.ui.form or ctx.ui.panel. Install in ' +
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
			? `For extensions, use ${docs_tool_name}: start with "custom-extensions" for behaviour and examples. Check "extension-api" for exact signatures and supported features in this running version. If the public API cannot do what the user asks, explain the limit rather than guessing.`
			: '',
		'Use svarness install npm:name [--project] for packages. Edit loose files with edit_file or write_file. File edits and F2 extension toggles take effect on the next /reload. If an extension blocks a call and the user did not ask to lift that rule, name the extension and ask; do not edit it to get past the block.',
	]
		.filter(Boolean)
		.join(' ');
}
