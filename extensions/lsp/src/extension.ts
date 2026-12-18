import type { HarnessApi } from 'svarness';
import { report_changes } from './report.ts';
import { LspSession } from './session.ts';
import { lsp_tools } from './tools.ts';

export default function register_lsp(api: HarnessApi) {
	const session = new LspSession({ cwd: api.cwd });
	api.on_dispose(() => session.stop());

	api.register_tools(lsp_tools(session));
	api.on('files_changed', async ({ files }, { signal }) => {
		const report = await report_changes(session, files, signal);

		if (!report) return;
		const { summary, counts, sections } = report;

		return (
			api.helpers.change_report?.({ summary, ...sections }) ??
			api.helpers.diagnostics_report(counts, sections)
		);
	});
}
