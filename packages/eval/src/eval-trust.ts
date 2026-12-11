import { relative, isAbsolute } from 'node:path';
import type { TrustStore } from '@svarness/model';

export type CasesTrustInput = {
	// The project folder, a real path.
	workspace: string;
	cases: string;
	// --approve (true) or --no-approve (false), for this run.
	override?: boolean;
	store: TrustStore;
};

const in_project = (workspace: string, path: string) => {
	const from = relative(workspace, path);

	return from !== '' && !from.startsWith('..') && !isAbsolute(from);
};

/**
 * Why a cases directory may not run, or undefined when it may. Cases
 * in_project the project are project files that start programs (`setup` and
 * `checks` run as you), so they follow the folder's trust decision as
 * `.svarness/mcp.json` does: `--approve` or `--no-approve`, then a
 * saved decision (`/trust`). A directory outside the project is one
 * the command line named, so it needs no decision.
 */
export function cases_trust_problem(
	input: CasesTrustInput,
): string | undefined {
	const { workspace, cases, override, store } = input;

	if (!in_project(workspace, cases)) return undefined;

	const trusted = override ?? store.saved(workspace)?.trusted;

	if (trusted) return undefined;

	return `${cases} holds commands that run as you, and ${workspace} is ${trusted === false ? 'not trusted' : 'not trusted yet'}. ${trusted === false ? 'Remove --no-approve or run /trust in svarness here' : 'Run svarness here and answer /trust, or pass --approve for this run'} (docs/trust.md).`;
}
