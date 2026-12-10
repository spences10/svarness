import { git_in, type Git } from './worktree.ts';

/** Who the commits svarness makes on the user's behalf are by. */
export type GitIdentity = {
	name: string;
	email: string;
	/** True when the user has no name or email set and a placeholder fills in. */
	placeholder: boolean;
};

const placeholder_name = 'svarness';
const placeholder_email = 'svarness@localhost';

async function setting(here: Git, key: string) {
	return (await here('config', key).catch(() => '')).trim();
}

/**
 * The identity `git config user.name` and `user.email` give in `cwd`. The
 * one place svarness decides who a commit is by; the placeholder fills
 * in only for a part the user has not set.
 */
export async function git_identity(
	cwd: string,
): Promise<GitIdentity> {
	const here = git_in(cwd);
	const name = await setting(here, 'user.name');
	const email = await setting(here, 'user.email');

	return {
		name: name || placeholder_name,
		email: email || placeholder_email,
		placeholder: !name || !email,
	};
}

/** `git -c` arguments that make a commit by `identity`. */
export function identity_args(identity: GitIdentity) {
	return [
		'-c',
		`user.name=${identity.name}`,
		'-c',
		`user.email=${identity.email}`,
	];
}

/** Said where the user sees the result, when a commit used the placeholder. */
export function placeholder_note(identity: GitIdentity) {
	return identity.placeholder
		? `git has no user.name and user.email here, so svarness's commits are by ${identity.name} <${identity.email}>. Set them with git config to use your own.`
		: undefined;
}
