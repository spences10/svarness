import {
	git_output,
	type GitOptions,
} from '@svarness/workspace-host/git';

// Commits made in the sandbox: no signing, no hooks. Who they are by is
// the sandbox repository's user.name and user.email, which the hand-in
// sets from the user's own (git_identity in @svarness/local).
export const sandbox_git =
	'git -c commit.gpgsign=false -c core.hooksPath=/dev/null';

/** Host Git for hand-in and hand-back. Callers pass a temporary index. */
export async function run_git(
	cwd: string,
	args: readonly string[],
	options: GitOptions = {},
) {
	const out = await git_output(cwd, args, {
		...options,
		failure: (stderr, error) =>
			`git ${args[0]} failed: ${stderr || `exit ${error.code}`}`,
	});

	return out.toString();
}

/** The real path of the repository's top folder. */
export async function repository_top(cwd: string) {
	return (
		await run_git(cwd, ['rev-parse', '--show-toplevel'])
	).trim();
}
