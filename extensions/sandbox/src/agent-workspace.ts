import type {
	Sandbox,
	SandboxProvider,
	SandboxRemote,
	SandboxUserFiles,
	SandboxWorkspace,
} from 'svarness';
import { error_text, run_script, script_command } from './files.ts';
import type { Checkout, GitHelpers } from './git.ts';
import { ref_commit, repository_top, run_git } from './git.ts';
import { return_changes, type HandBack } from './hand-back.ts';
import { baseline_ref, hand_in, type HandIn } from './hand-in.ts';
import { sandbox_name } from './setup/workspace.ts';
import { write_sandbox_file } from './transfer.ts';
import { copy_user_context, user_folder } from './user-context.ts';

type SandboxOpenOptions = {
	user_files?: SandboxUserFiles;
	image?: { name: string; contents?: string };
};

function sandbox_remote(sandbox: Sandbox): SandboxRemote {
	return {
		root: sandbox.root,
		shell: (command, options) => sandbox.shell(command, options),
		read_file: (path, max, signal) =>
			sandbox.read_file(path, max, signal),
		script: (script, args, options) =>
			sandbox.shell(script_command(script, args), options),
		file_script: (script, args, signal, problems) =>
			run_script(sandbox, script, args, signal, problems),
		write_file: (path, data, signal) =>
			write_sandbox_file(sandbox, path, data, signal),
	};
}

type SandboxResult = Awaited<ReturnType<SandboxWorkspace['close']>>;

const base_ref = (name: string) => `refs/svarness/sandboxes/${name}`;

const returned_ref = (name: string) =>
	`refs/svarness/returned/${name}`;

async function repository(cwd: string, helpers: GitHelpers) {
	try {
		return await repository_top(cwd, helpers);
	} catch {
		throw new Error(
			'A sandbox needs a git repository, and this folder is not in one.',
		);
	}
}

async function settle(
	top: Checkout,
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

	if (returned.delete_error)
		await run_git(top, ['update-ref', returned_ref(name), commit]);
	await run_git(top, ['update-ref', '-d', base_ref(name)]);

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

export async function open_sandbox_workspace(
	cwd: string,
	provider: SandboxProvider,
	agent: string,
	helpers: GitHelpers,
	options: SandboxOpenOptions = {},
): Promise<SandboxWorkspace> {
	const top = await repository(cwd, helpers);
	const branch = `agents/${agent}`;
	const name = sandbox_name(cwd, agent);

	await run_git(top, ['check-ref-format', '--branch', branch]);

	if (await ref_commit(top, `refs/heads/${branch}`))
		throw new Error(
			`The branch ${branch} already exists, kept from an earlier agent.`,
		);

	if (await provider.exists(name))
		throw new Error(
			`Sandbox ${name} of an earlier agent ${agent} is still at ${provider.id}. /sandbox clean brings its changes back and deletes it.`,
		);
	const sandbox = await provider.open(name);
	const place = { repo: top.cwd, root: sandbox.root, user_folder };
	let handed: HandIn;
	let user: Awaited<ReturnType<typeof copy_user_context>>;

	try {
		handed = await hand_in({
			helpers,
			repo: cwd,
			sandbox,
			name: agent,
		});
		await run_git(top, ['update-ref', base_ref(name), handed.base]);
		user = await copy_user_context(
			sandbox,
			options.user_files?.(place) ?? [],
		);
	} catch (error) {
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

	let closing: Promise<SandboxResult> | undefined;

	const close = async () => {
		const returned = await return_changes({
			helpers,
			repo: top.cwd,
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
		remote: sandbox_remote(sandbox),
		intro: `Your tools run in a sandbox at ${sandbox.root}, not in the user's checkout. Relative paths and commands start there. Any repository changes left when you are stopped come back as one commit on ${branch}, even if you have not committed them.`,
		branch,
		place: { ...place, copied: user.copied },
		notes,
		close: () => (closing ??= close()),
	};
}

export type Recovered =
	| {
			ok: true;
			branch?: string;
	  }
	| { ok: false; error: string };

export async function recover_sandbox(
	cwd: string,
	provider: SandboxProvider,
	left: { name: string; agent: string },
	helpers: GitHelpers,
): Promise<Recovered> {
	const { name, agent } = left;

	try {
		const top = await repository(cwd, helpers);

		if (await ref_commit(top, returned_ref(name))) {
			await provider.remove(name);
			await run_git(top, ['update-ref', '-d', returned_ref(name)]);

			return { ok: true };
		}

		const base = await ref_commit(top, base_ref(name));

		if (!base)
			return {
				ok: false,
				error: `no record here of the commit sandbox ${name} started from, so its changes cannot be brought back. Delete it at the provider if you do not need them.`,
			};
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
			helpers,
			repo: top.cwd,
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
			error: error_text(error),
		};
	}
}
