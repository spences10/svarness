import { LspSession, lsp_tools, report_changes } from '@svarness/lsp';
import type { Extension } from '../extension.ts';

// Language-server diagnostics and navigation for the model. The servers
// start the first time a file needs one and stop when the app closes.
export const lsp: Extension<LspSession> = {
	id: 'lsp',
	commands: [],
	start: ({ cwd, hidden_env }) => new LspSession({ cwd, hidden_env }),
	tools: (session) => (session ? lsp_tools(session) : []),
	report: (session) => (files, signal) =>
		report_changes(session, files, signal),
	mount: (_host, session) => ({
		dispose: () => void session?.stop(),
	}),
	web: {
		terminal_only:
			'it has no screen of its own: tool results and the turn-end diagnostics are text in the reply, which both screens show',
	},
};
