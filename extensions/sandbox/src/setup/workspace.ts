// Which of svarness's sandboxes belong to this workspace. Providers
// label each sandbox with its svarness name (`svarness.name`), and the
// name starts with an id of the workspace's path, so clean-up finds
// this workspace's sandboxes without sending the path to the provider.
import { createHash } from 'node:crypto';
import type { BuiltProvider, SkippedProvider } from './plan.ts';

/** Eight hex characters of the path's SHA-256. */
export const workspace_id = (cwd: string) =>
	createHash('sha256').update(cwd).digest('hex').slice(0, 8);

/** What a probe's throwaway sandbox is named from (probe/run.ts). */
export const probe_sandbox_prefix = 'svarness-probe-';

/** The sandbox name for an agent in this workspace. */
export const sandbox_name = (cwd: string, agent: string) =>
	`${workspace_id(cwd)}-${agent}`;

/** One of this workspace's sandboxes at a provider. */
export type LeftSandbox = {
	provider: string;
	label: string;
	name: string;
	agent: string;
	/** An image probe's sandbox: it holds no work, so it is only deleted. */
	probe?: true;
};

export type LeftOver = {
	sandboxes: LeftSandbox[];
	/** Providers that could not be asked, with their error. */
	failed: { label: string; error: string }[];
};

/**
 * This workspace's sandboxes whose agent is not in `live` and that
 * `elsewhere` does not say another svarness window is using (owners.ts),
 * and every image probe's sandbox unless `probing` says this session
 * is probing now.
 */
export async function left_over(
	providers: readonly (BuiltProvider | SkippedProvider)[],
	cwd: string,
	live: ReadonlySet<string> = new Set(),
	elsewhere: (name: string) => boolean = () => false,
	probing = false,
	session?: string,
): Promise<LeftOver> {
	const prefix = `${workspace_id(cwd)}-`;
	const found: LeftOver = { sandboxes: [], failed: [] };

	await Promise.all(
		providers.map(async (built) => {
			if ('reason' in built) {
				found.failed.push({
					label: built.entry.label,
					error: built.reason,
				});

				return;
			}

			const { entry, provider } = built;

			try {
				for (const {
					name,
					session: owner,
				} of await provider.list()) {
					if (session !== undefined && session !== owner) continue;

					if (name.startsWith(probe_sandbox_prefix)) {
						if (!probing && session === undefined)
							found.sandboxes.push({
								provider: entry.id,
								label: entry.label,
								name,
								agent: '',
								probe: true,
							});

						continue;
					}

					const agent = name.slice(prefix.length);

					if (
						name.startsWith(prefix) &&
						!live.has(agent) &&
						!elsewhere(name)
					)
						found.sandboxes.push({
							provider: entry.id,
							label: entry.label,
							name,
							agent,
						});
				}
			} catch (cause) {
				found.failed.push({
					label: entry.label,
					error:
						cause instanceof Error ? cause.message : String(cause),
				});
			}
		}),
	);

	return found;
}
