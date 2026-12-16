import { git_in, type Git } from './worktree.ts';

export type GitIdentity = {
	name: string;
	email: string;
	placeholder: boolean;
};

const placeholder_name = 'svarness';
const placeholder_email = 'svarness@localhost';

async function setting(here: Git, key: string) {
	return (await here('config', key).catch(() => '')).trim();
}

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

export function identity_args(identity: GitIdentity) {
	return [
		'-c',
		`user.name=${identity.name}`,
		'-c',
		`user.email=${identity.email}`,
	];
}

export function placeholder_note(identity: GitIdentity) {
	return identity.placeholder
		? `git has no user.name and user.email here, so svarness's commits are by ${identity.name} <${identity.email}>. Set them with git config to use your own.`
		: undefined;
}
