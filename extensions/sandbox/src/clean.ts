import type { ExtensionContext } from '@svarness/domain/extension-api';
import type { SandboxSetup } from './setup/session.ts';
import type { LeftOver, LeftSandbox } from './setup/workspace.ts';

type Panel = ExtensionContext['ui']['panel'];

// Esc dismisses progress, not a hand-back that is already in flight.
async function cleanup_progress<T>(
	panel: Panel,
	title: string,
	work: Promise<T>,
	text?: string,
) {
	const controller = new AbortController();

	try {
		return await Promise.race([
			work,
			panel(
				{ kind: 'busy', title, text, footer: 'Esc close' },
				controller.signal,
			).then(() => undefined),
		]);
	} finally {
		controller.abort();
	}
}

const id_of = (s: LeftSandbox) => `${s.provider}/${s.name}`;

function choices(left: readonly LeftSandbox[]) {
	return [
		{
			id: '*',
			label: `Bring back and delete all ${left.length}`,
			description:
				'Changes come back as branches agents/<name> first; a sandbox whose changes cannot come back is kept. Image probe sandboxes hold no work and are just deleted. Another svarness window here may use them',
		},
		...left.map((s) => ({
			id: id_of(s),
			label: s.probe
				? 'Delete an image probe’s sandbox'
				: `Bring back and delete ${s.agent}`,
			description: `${s.label} · ${s.name}`,
		})),
	];
}

export async function clean_sandboxes(
	setup: SandboxSetup,
	panel: Panel,
	signal: AbortSignal,
	startup?: { session: string; found: LeftOver },
) {
	const current = () =>
		!signal.aborted &&
		(!startup || setup.session() === startup.session);

	const title = `Sandboxes svarness left in this ${startup ? 'session' : 'workspace'} · Esc keeps them`;

	const found =
		startup?.found ??
		(await cleanup_progress(
			panel,
			title,
			setup.left_over(),
			'Looking…',
		));

	if (!found || !current()) return;
	let left = found.sandboxes;

	if (!left.length) {
		const failed = found.failed
			.map((x) => `${x.label}: ${x.error}`)
			.join(' · ');

		if (failed) throw new Error(failed);

		return 'No sandboxes left from this workspace.';
	}

	let deleted = 0;
	const branches: string[] = [];

	const summary = () =>
		deleted
			? `Deleted ${deleted} sandbox${deleted === 1 ? '' : 'es'}${branches.length ? `; changes on ${branches.join(', ')}` : ''}.`
			: undefined;

	while (left.length && current()) {
		const id = await panel({
			kind: 'pick',
			title,
			options: choices(left),
			empty: 'No matches',
		});

		if (!id || !current()) break;

		const chosen =
			id === '*' ? left : left.filter((s) => id_of(s) === id);

		const removed = await cleanup_progress(
			panel,
			'Sandboxes · bringing changes back…',
			setup.remove(chosen),
		).catch((error) => {
			throw new Error(
				`Deleting failed · ${error instanceof Error ? error.message : String(error)}`,
			);
		});

		if (!removed || !current()) break;
		deleted += removed.deleted;
		branches.push(...removed.branches);

		if (removed.kept.length)
			throw new Error(
				[
					summary(),
					...removed.kept.map(
						(k) => `Kept ${k.sandbox.name}: ${k.error}`,
					),
				]
					.filter(Boolean)
					.join(' · '),
			);
		left = left.filter((s) => !chosen.includes(s));
	}

	return summary();
}
