import type {
	SandboxPlace,
	SandboxUserFiles,
} from '@svarness/domain/extension-sandbox';
import { ref_commit, repository_top, run_git } from './git.ts';
import { return_changes, type HandBack } from './hand-back.ts';
import { baseline_ref, hand_in, type HandIn } from './hand-in.ts';
import { create_sandbox_runner } from './runner.ts';
import { sandbox_name } from './setup/workspace.ts';
import { create_sandbox_tools } from './tools.ts';
import type { Sandbox, SandboxProvider } from './types.ts';
import { copy_user_context, user_folder } from './user-context.ts';

export type SandboxOpenOptions = {
	user_files?: SandboxUserFiles;
	image?: { name: string; contents?: string };
};

export function create_sandbox_ports(sandbox: Sandbox) {
	const tools = create_sandbox_tools(sandbox);

	return {
		writer: tools.writer,
		shell: create_sandbox_runner(sandbox),
		views: { run: tools.view_script },
		tools: {
			read: tools.read,
			read_image: tools.read_image,
			read_text: tools.read_text,
			list: tools.list,
			codemode: tools.codemode,
		},
		sandbox: true,
	};
}

export type SandboxResult = {
	branch: string;
	kept: boolean;
	commits: number;
	diffstat: string;
	note?: string;
};

export type SandboxWorkspace = {
	sandbox: string;
	root: string;
	intro: string;
	branch: string;
	ports: ReturnType<typeof create_sandbox_ports> & {
		place: SandboxPlace;
	};
	notes: string[];
	close(): Promise<SandboxResult>;
};

const base_ref = (name: string) => `refs/svarness/sandboxes/${name}`;

const returned_ref = (name: string) =>
	`refs/svarness/returned/${name}`;

async function repository(cwd: string) {
	try {
		return await repository_top(cwd);
	} catch {
		throw new Error(
			'A sandbox needs a git repository, and this folder is not in one.',
		);
	}
}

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
	options: SandboxOpenOptions = {},
): Promise<SandboxWorkspace> {
	const top = await repository(cwd);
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
	const place = { repo: top, root: sandbox.root, user_folder };
	let handed: HandIn;
	let user: Awaited<ReturnType<typeof copy_user_context>>;

	try {
		handed = await hand_in({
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
			place: { ...place, copied: user.copied },
		},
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
): Promise<Recovered> {
	const { name, agent } = left;

	try {
		const top = await repository(cwd);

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
	}
}
