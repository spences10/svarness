import { createHash } from 'node:crypto';
import type { BuiltProvider, SkippedProvider } from './plan.ts';

export const workspace_id = (cwd: string) =>
	createHash('sha256').update(cwd).digest('hex').slice(0, 8);

export const probe_sandbox_prefix = 'svarness-probe-';

export const sandbox_name = (cwd: string, agent: string) =>
	`${workspace_id(cwd)}-${agent}`;

export type LeftSandbox = {
	provider: string;
	label: string;
	name: string;
	agent: string;
	probe?: true;
};

export type LeftOver = {
	sandboxes: LeftSandbox[];
	failed: { label: string; error: string }[];
};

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
