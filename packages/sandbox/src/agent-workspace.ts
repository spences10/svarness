// An agent's sandbox, opened as the team opens a worktree
// (packages/local/src/workspace-ports.ts): a sandbox at the provider with
// the repository handed in, and the ports a Conversation takes rooted in
// it. Closing brings the agent's changes back as branch `agents/<name>`
// and deletes the sandbox only once the branch exists.
//
// The local commit the changes go on is kept as a ref until they are
// back, so clean-up can hand back a sandbox an agent left behind
// (`recover_sandbox`) before deleting it.
import type { BoxCopy, BoxPlace } from '@svarness/model';
import { repository_top, run_git } from './git.ts';
import { return_changes, type HandBack } from './hand-back.ts';
import { baseline_ref, hand_in, type HandIn } from './hand-in.ts';
import {
	create_sandbox_checker,
	create_sandbox_runner,
} from './runner.ts';
import { claim_owner } from './setup/owners.ts';
import { sandbox_name } from './setup/workspace.ts';
import { create_sandbox_tools } from './tools.ts';
import type { Sandbox, SandboxProvider } from './types.ts';
import { copy_user_context } from './user-context.ts';

export type SandboxOpenOptions = {
	/** The local claims folder shared by all windows and providers. */
	owners: string;
	/**
	 * The user's files outside the repository that the agent's prompt
	 * names, given the repository's top folder; copied in after the
	 * hand-in (user-context.ts).
	 */
	user_context?: (top: string) => readonly BoxCopy[];
	/** The image the sandbox starts from, with what its probe found. */
	image?: { name: string; contents?: string };
};

/**
 * The ports of a conversation whose tools run in `sandbox`: the file
 * tools, writer, shell, check and views. `sandbox: true` tells the team
 * that none of them runs on this machine.
 */
export function create_sandbox_ports(sandbox: Sandbox) {
	const tools = create_sandbox_tools(sandbox);

	return {
		writer: tools.writer,
		shell: create_sandbox_runner(sandbox),
		checker: create_sandbox_checker(sandbox),
		views: { run: tools.view_script },
		tools: {
			read: tools.read,
			list: tools.list,
			codemode: tools.codemode,
		},
		sandbox: true,
	};
}

/** What the agent's branch holds once its sandbox is closed. */
export type SandboxResult = {
	branch: string;
	/** False when the agent changed nothing: no branch is left. */
	kept: boolean;
	/** 1 when the changes came back as a commit, else 0. */
	commits: number;
	/** `git diff --stat` of the commit; empty when there is none. */
	diffstat: string;
	/** Set when the sandbox could not be deleted. */
	note?: string;
};

/** An agent's sandbox; the shape `Team` opens (OpenedWorkspace). */
export type SandboxWorkspace = {
	/** The sandbox's name at the provider. */
	sandbox: string;
	/** The repository's folder in the sandbox. */
	root: string;
	/** What the agent is told with its task. */
	intro: string;
	branch: string;
	ports: ReturnType<typeof create_sandbox_ports> & {
		/** Where the repository is here and in the sandbox. */
		place: BoxPlace;
	};
	notes: string[];
	/**
	 * Brings the changes back as `branch`, then deletes the sandbox.
	 * Rejects, keeping the sandbox, when the changes cannot come back.
	 */
	close(): Promise<SandboxResult>;
};

// Where the hand-in's base waits until the changes are back, and where it
// moves when they are back but the sandbox could not be deleted.
function recovery_refs(provider: string, name: string) {
	return {
		base: `refs/svarness/sandboxes/${provider}/${name}`,
		returned: `refs/svarness/returned/${provider}/${name}`,
	};
}

async function ref_commit(top: string, ref: string) {
	try {
		return (
			await run_git(top, [
				'rev-parse',
				'--verify',
				'--quiet',
				`${ref}^{commit}`,
			])
		).trim();
	} catch {
		// A failed lookup can mean a broken ref. Before treating it as
		// absent, ask Git to verify that there really is no such ref.
		await run_git(top, ['update-ref', '--stdin'], {
			input: `verify ${JSON.stringify(ref)}\n`,
		});
	}
}

async function repository(cwd: string) {
	try {
		return await repository_top(cwd);
	} catch {
		throw new Error(
			'A sandbox needs a git repository, and this folder is not in one.',
		);
	}
}

// The branch the changes came back on, with its diffstat. A branch with
// nothing on it is deleted, as a worktree's is. The base's ref moves out
// of the way: to nothing once the sandbox is gone, else to `returned`.
async function settle(
	top: string,
	name: string,
	base: string,
	returned: HandBack & { delete_error?: string },
	where: string,
): Promise<SandboxResult> {
	const { branch, commit, changed } = returned;

	const diffstat = changed
		? (await run_git(top, ['diff', '--stat', base, commit])).trim()
		: '';

	if (!changed)
		await run_git(top, [
			'update-ref',
			'-d',
			`refs/heads/${branch}`,
			commit,
		]);

	const refs = recovery_refs(where, name);

	if (returned.delete_error)
		await run_git(top, ['update-ref', refs.returned, commit]);
	await run_git(top, ['update-ref', '-d', refs.base, base]);

	return {
		branch,
		kept: changed,
		commits: changed ? 1 : 0,
		diffstat,
		...(returned.delete_error && {
			note: `Sandbox ${name} at ${where} could not be deleted: ${returned.delete_error}. /sandbox clean deletes it.`,
		}),
	};
}

/**
 * Opens a sandbox at `provider` for the agent `agent` and hands the
 * repository `cwd` is in to it. Rejects before opening one when the
 * branch `agents/<agent>` exists, or an earlier sandbox of that name is
 * left at the provider.
 */
export async function open_sandbox_workspace(
	cwd: string,
	provider: SandboxProvider,
	agent: string,
	options: SandboxOpenOptions,
): Promise<SandboxWorkspace> {
	const name = sandbox_name(cwd, agent);
	const release = claim_owner(options.owners, name);

	try {
		const opened = await open_claimed(
			cwd,
			provider,
			agent,
			name,
			options,
		);

		let closing: Promise<SandboxResult> | undefined;

		return {
			...opened,
			close: () => (closing ??= opened.close().finally(release)),
		};
	} catch (cause) {
		release();
		throw cause;
	}
}

async function open_claimed(
	cwd: string,
	provider: SandboxProvider,
	agent: string,
	name: string,
	options: SandboxOpenOptions,
): Promise<SandboxWorkspace> {
	const top = await repository(cwd);
	const branch = `agents/${agent}`;
	const refs = recovery_refs(provider.id, name);

	await run_git(top, ['check-ref-format', '--branch', branch]);

	if (await ref_commit(top, `refs/heads/${branch}`))
		throw new Error(
			`The branch ${branch} already exists, kept from an earlier agent.`,
		);

	if (await provider.exists(name))
		throw new Error(
			`Sandbox ${name} of an earlier agent ${agent} is still at ${provider.id}. /sandbox clean brings its changes back and deletes it.`,
		);
	// A failed delete may have succeeded later. Its receipt must not
	// authorize deletion of the next sandbox at this provider.
	await run_git(top, ['update-ref', '-d', refs.returned]);
	const sandbox = await provider.open(name);
	let handed: HandIn;
	let user: Awaited<ReturnType<typeof copy_user_context>>;

	try {
		handed = await hand_in({
			repo: cwd,
			sandbox,
			name: agent,
		});
		await run_git(top, ['update-ref', refs.base, handed.base]);
		user = await copy_user_context(
			sandbox,
			options.user_context?.(top) ?? [],
		);
	} catch (error) {
		// Nothing of the agent's is in it yet.
		await sandbox.destroy().catch(() => {});
		throw error;
	}

	const notes = handed.skipped.length
		? [
				`${handed.skipped.length} of the repository's paths stayed on this machine (not regular files); the agent does not get their working copy (a committed version is in the git history when that was sent).`,
			]
		: [];

	if (handed.note) notes.push(handed.note);
	notes.push(handed.history.note);

	notes.push(...user.notes);

	if (options.image)
		notes.push(
			options.image.contents
				? `The sandbox's image ${options.image.name} has: ${options.image.contents} Anything not listed there may be missing.`
				: `The sandbox's image ${options.image.name} was not probed, so what it has is unknown: check for a tool before using it.`,
		);

	const close = async () => {
		const returned = await return_changes({
			repo: top,
			sandbox,
			hand_in: handed,
			name: agent,
		});

		if (!returned.ok)
			throw new Error(
				`The changes of agent ${agent} did not come back, so sandbox ${name} at ${provider.id} is kept: ${returned.error}. /sandbox clean tries again.`,
			);

		return settle(top, name, handed.base, returned, provider.id);
	};

	return {
		sandbox: name,
		root: sandbox.root,
		intro: `Your tools run in a sandbox at ${sandbox.root}, not in the user's checkout. Relative paths and commands start there. Any repository changes left when you are stopped come back as one commit on ${branch}, even if you have not committed them.`,
		branch,
		ports: {
			...create_sandbox_ports(sandbox),
			place: { repo: top, root: sandbox.root, copied: user.copied },
		},
		notes,
		close,
	};
}

/** What clean-up did with one left-over sandbox. */
export type Recovered =
	| {
			ok: true;
			/** Absent when the sandbox held no changes, or they were back. */
			branch?: string;
	  }
	| { ok: false; error: string };

/**
 * Brings a left-over sandbox's changes back as `agents/<agent>`, then
 * deletes it. A sandbox whose changes are already back is just deleted.
 * Anything else that fails keeps it: unrecovered work is never deleted.
 */
export async function recover_sandbox(
	cwd: string,
	provider: SandboxProvider,
	left: { name: string; agent: string },
	owners: string,
): Promise<Recovered> {
	const { name, agent } = left;
	let release: (() => void) | undefined;

	try {
		// It may have been opened since clean-up listed it.
		release = claim_owner(owners, name);
		const top = await repository(cwd);
		const refs = recovery_refs(provider.id, name);
		const base = await ref_commit(top, refs.base);
		const receipt = await ref_commit(top, refs.returned);

		if (base && receipt)
			return {
				ok: false,
				error: `conflicting recovery records for ${name} at ${provider.id}. Check its changes at the provider.`,
			};

		if (receipt) {
			await provider.remove(name);
			await run_git(top, [
				'update-ref',
				'-d',
				refs.returned,
				receipt,
			]);

			return { ok: true };
		}

		// A name alone cannot identify the provider, even when only one
		// key is set. Never use or consume such a record for hand-back.
		if (!base) {
			const legacy =
				(await ref_commit(top, `refs/svarness/sandboxes/${name}`)) ??
				(await ref_commit(top, `refs/svarness/returned/${name}`));

			return {
				ok: false,
				error: legacy
					? `the recovery record for ${name} does not name a provider. Save its changes at ${provider.id} before deleting it.`
					: `no record here of the commit sandbox ${name} started from, so its changes cannot be brought back. Delete it at the provider if you do not need them.`,
			};
		}

		const sandbox = await provider.open(name);

		const found = await sandbox.shell(
			`git rev-parse --verify ${baseline_ref}`,
		);

		if (found.exit_code !== 0)
			return {
				ok: false,
				error: `sandbox ${name} has no baseline commit: ${found.stderr.trim() || found.stdout.trim()}`,
			};

		const returned = await return_changes({
			repo: top,
			sandbox,
			hand_in: { base, baseline: found.stdout.trim() },
			name: agent,
		});

		if (!returned.ok) return { ok: false, error: returned.error };

		const result = await settle(
			top,
			name,
			base,
			returned,
			provider.id,
		);

		if (result.note) return { ok: false, error: result.note };

		return {
			ok: true,
			...(result.kept && { branch: result.branch }),
		};
	} catch (error) {
		return {
			ok: false,
			error: error instanceof Error ? error.message : String(error),
		};
	} finally {
		release?.();
	}
}
