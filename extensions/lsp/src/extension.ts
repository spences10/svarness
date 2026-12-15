import type { ExtensionApi } from '@svarness/domain/extension-api';
import { report_changes } from './report.ts';
import { LspSession } from './session.ts';
import { lsp_tools } from './tools.ts';

// The client starts a server only when a file needs it.
export function register_lsp(api: ExtensionApi) {
	const session = new LspSession({ cwd: api.cwd });
	api.on_dispose(() => session.stop());

	for (const tool of lsp_tools(session)) api.register_tool(tool);
	api.on('files_changed', ({ files }, { signal }) =>
		report_changes(session, files, signal),
	);
}
