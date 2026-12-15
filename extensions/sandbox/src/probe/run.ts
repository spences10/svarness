// Probing an image: a throwaway sandbox is opened from it, one
// read-only `sh` script lists what it has, and the sandbox is
// deleted. Ported from werker's image probe
// (../werkerai/packages/runtime/src/sandbox/probe.ts, MIT), for the
// providers svarness builds (providers/index.ts).
import { randomUUID } from 'node:crypto';
import {
	sandbox_providers,
	type ProviderEntry,
} from '../providers/index.ts';
import type { SandboxKeys } from '../setup/keys.ts';
import { managed, SandboxLimits } from '../setup/managed.ts';
import { provider_allowed, provider_key } from '../setup/plan.ts';
import type { SandboxSettings } from '../setup/settings.ts';
import { probe_sandbox_prefix } from '../setup/workspace.ts';
import type {
	Sandbox,
	SandboxNetwork,
	SandboxProvider,
} from '../types.ts';
import {
	key_id_of,
	probe_due,
	read_probe_results,
	save_probe_result,
	type ProbeResult,
} from './results.ts';
import {
	contents_line,
	missing_required,
	probe_script,
	read_probe,
} from './script.ts';

/** The longest a probe waits for its one command. */
export const probe_timeout_ms = 5 * 60_000;

/** What one probe found, before it is stamped with time and key. */
export type Probed = Omit<ProbeResult, 'at' | 'key_id'>;

/** What a probe has opened so far, to delete it whatever happens. */
type Opened = { provider?: SandboxProvider; sandbox?: Sandbox };

/** A probe sandbox is stopped this long after the probe's time is up. */
const probe_life_margin_ms = 2 * 60_000;

const failed = (error: string): Probed => ({
	contents: null,
	missing: [],
	error,
	note: null,
});

// A probe only reads what is installed: no network where the provider
// can keep that, else the provider's default.
const probe_network = (entry: ProviderEntry): SandboxNetwork =>
	entry.networks.includes('none') ? 'none' : 'open';

/**
 * Probes `image` at the provider `entry`. Never throws: a failure is
 * the result's `error`. The throwaway sandbox is always deleted.
 */
export async function probe_image(
	entry: ProviderEntry,
	options: { folder: string; key?: string; image: string },
	timeout_ms = probe_timeout_ms,
): Promise<Probed> {
	const name = `${probe_sandbox_prefix}${randomUUID().slice(0, 8)}`;

	const opened: Opened = {};

	const probed = await probe_in(
		entry,
		options,
		timeout_ms,
		name,
		opened,
	);

	try {
		if (opened.sandbox) await opened.sandbox.destroy();
		else await opened.provider?.remove(name);
	} catch (cause) {
		const said =
			cause instanceof Error ? cause.message : String(cause);

		return {
			...probed,
			note: `the probe sandbox ${name} at ${entry.id} could not be deleted (${said}); /sandbox clean deletes it`,
		};
	}

	return probed;
}

async function probe_in(
	entry: ProviderEntry,
	options: { folder: string; key?: string; image: string },
	timeout_ms: number,
	name: string,
	opened: Opened,
): Promise<Probed> {
	try {
		const create = await entry.load();

		// Stopped soon even if deleting it fails.
		const life = timeout_ms + probe_life_margin_ms;

		const provider = managed(
			create({
				...options,
				network: probe_network(entry),
				longest_life_ms: life,
			}),
			new SandboxLimits(Infinity, life),
		);

		opened.provider = provider;
		opened.sandbox = await provider.open(name);

		const result = await opened.sandbox.shell(probe_script, {
			timeout_ms,
		});

		const found = read_probe(result.stdout);

		if (!found) {
			const said = (result.stderr || result.stdout)
				.trim()
				.slice(-300);

			return failed(
				result.timed_out
					? 'the probe timed out in the image'
					: `the probe did not finish in the image (exit ${result.exit_code})${said ? `: ${said}` : ''}`,
			);
		}

		return {
			contents: contents_line(found),
			missing: [...missing_required(found)],
			error: null,
			note: null,
		};
	} catch (cause) {
		return failed(
			cause instanceof Error ? cause.message : String(cause),
		);
	}
}

export type ProbeRun = {
	keys: SandboxKeys;
	settings: SandboxSettings;
	/** Where results are kept (sandbox-probes.json). */
	path: string;
	/** Where a provider may keep state on this machine. */
	folder: string;
	/** Probe every image, due or not. */
	force?: boolean;
	entries?: readonly ProviderEntry[];
	now?: () => number;
	/** Tests pass their own. Default: probe_image. */
	probe?: typeof probe_image;
	/** After each result is saved. */
	on_result?: () => void;
};

/**
 * Probes each listed image that is due, one at a time, of the
 * providers the settings allow and that have their key. Results are
 * saved as they come. Returns how many images were probed.
 */
export async function run_probes(run: ProbeRun) {
	const {
		keys,
		settings,
		path,
		folder,
		force = false,
		entries = sandbox_providers,
		now = Date.now,
		probe = probe_image,
	} = run;

	let count = 0;

	for (const entry of entries) {
		const key = provider_key(entry, keys);

		if (!provider_allowed(entry, settings) || (entry.key && !key))
			continue;

		for (const image of settings.images[entry.id] ?? []) {
			const key_id = key_id_of(key);
			const last = read_probe_results(path)[entry.id]?.[image];

			if (!force && !probe_due(settings.probe, last, key_id, now()))
				continue;

			const found = await probe(entry, { folder, key, image });

			save_probe_result(path, entry.id, image, {
				...found,
				at: now(),
				key_id,
			});
			count += 1;
			run.on_result?.();
		}
	}

	return count;
}
