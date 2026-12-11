import { decide_trust, type TrustStore } from '@svarness/model';
import { isAbsolute, relative } from 'node:path';

export type CasesTrustInput = {
	// The project folder, a real path.
	workspace: string;
	cases: string;
	// --approve (true) or --no-approve (false), for this run.
	override?: boolean;
	// The Project trust setting: ask, always or never.
	setting: string;
	store: TrustStore;
};

const in_project = (workspace: string, path: string) => {
	const from = relative(workspace, path);

	return from !== '' && !from.startsWith('..') && !isAbsolute(from);
};

/**
 * Why a cases directory may not run, or undefined when it may. Cases
 * inside the project are project files that start programs (`setup` and
 * `checks` run as you), so they follow the folder's trust exactly as
 * `.svarness/mcp.json` does (`decide_trust` in `@svarness/model`): the
 * command line, then a saved decision for the folder or a parent, then
 * the Project trust setting. A directory outside the project is one the
 * command line named, so it needs no decision.
 */
export function cases_trust_problem(
	input: CasesTrustInput,
): string | undefined {
	const { workspace, cases, override, setting, store } = input;

	if (!in_project(workspace, cases)) return undefined;

	const { trusted, from } = decide_trust({
		cwd: workspace,
		store,
		setting,
		override,
	});

	if (trusted) return undefined;

	const state = trusted === false ? 'not trusted' : 'not trusted yet';

	const fix =
		trusted === false
			? 'Change it with /trust in svarness here, the Project trust setting, or --approve for this run'
			: 'Run svarness here and answer /trust, set Project trust to Always, or pass --approve for this run';

	return `${cases} holds commands that run as you, and ${workspace} is ${state} (${from}). ${fix} (docs/trust.md).`;
}
