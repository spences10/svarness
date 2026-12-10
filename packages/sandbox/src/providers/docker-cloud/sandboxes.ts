// Finding, creating, starting, stopping and deleting svarness's Docker
// cloud sandboxes. Each is named and labelled after its agent, so a
// later run finds it again and clean-up lists only svarness's. Ported
// from werker's docker-cloud/sandboxes.ts (MIT).
import type { SandboxNetwork } from '../../types.ts';
import { listed_session, session_label } from '../session-label.ts';
import type { DockerCloudApi, DockerJson } from './api.ts';
import type { Remote } from './wire.ts';

/** Marks every sandbox svarness makes, so it can list them. */
export const docker_scope_label = 'svarness.scope';
export const docker_name_label = 'svarness.name';
const scope = 'svarness';

export const display_name = (name: string) => `${scope}-${name}`;

/** The CPU and memory pairs Docker Cloud Sandboxes sells. */
export const docker_cloud_sizes = {
	micro: { cpus: 1, memory_mib: 2048 },
	small: { cpus: 2, memory_mib: 4096 },
	medium: { cpus: 4, memory_mib: 8192 },
	large: { cpus: 8, memory_mib: 16_384 },
	xl: { cpus: 16, memory_mib: 32_768 },
} as const;

export type DockerCloudSize = keyof typeof docker_cloud_sizes;

export type CreateSettings = {
	/**
	 * The image a sandbox starts from. Docker Cloud has no default, so
	 * `create_body` refuses to make one without it.
	 */
	image: string | undefined;
	session?: string;
	size: DockerCloudSize;
	/** Docker stops the sandbox this long after it starts. */
	longest_life_seconds: number;
	/** Absent is `open`. */
	network?: SandboxNetwork;
};

/**
 * A lowercase DNS name of two or more labels, such as `example.com`:
 * the form a real sandbox was measured to honour. Wildcards, ports,
 * schemes, paths, IP addresses and CIDRs are refused, because they are
 * not verified to mean the same on Docker as on Daytona and a
 * restriction must never be sent wider than asked.
 */
const docker_site =
	/^(?=.{1,253}$)(?:[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z][a-z0-9-]{0,61}[a-z0-9]$/;

/**
 * What Docker is sent for the Sandbox network setting. Open sends no
 * policy, so the account's default applies. None and Allowed sites are
 * a `denyAll` policy, with the sites as `allowNetworks`; an Allowed
 * sites list that is empty is None. A site Docker cannot honour throws,
 * so a sandbox is never made more open than the setting asks.
 */
export function network_policies(
	network: SandboxNetwork = 'open',
): DockerJson[] {
	if (network === 'open') return [];

	const sites = network === 'none' ? [] : network.allow;

	const refused = sites.find((site) => !docker_site.test(site));

	if (refused !== undefined)
		throw new Error(
			`Docker Cloud cannot keep "${refused}" in Sandbox sites: it takes only host names such as example.com, with no wildcard, port, scheme, path or IP address.`,
		);

	return [
		sites.length
			? { mode: 'denyAll', allowNetworks: [...sites] }
			: { mode: 'denyAll' },
	];
}

const create_timeout_ms = 600_000;
const settle_timeout_ms = 180_000;
const delete_attempts = 3;

export const wait = (ms: number, signal?: AbortSignal) =>
	new Promise<void>((done, fail) => {
		signal?.throwIfAborted();
		const timer = setTimeout(done, ms);

		signal?.addEventListener(
			'abort',
			() => {
				clearTimeout(timer);
				fail(signal.reason);
			},
			{ once: true },
		);
	});

/** Docker still lists a sandbox while it deletes it. */
const is_gone = (remote: Remote) => remote.status === 'deleting';

async function find(api: DockerCloudApi, name: string) {
	const shown = display_name(name);
	const listed = await api.list(`display_name=${shown}`);

	return (
		listed.find(
			(remote) =>
				remote.display_name === shown &&
				remote.labels[docker_scope_label] === scope &&
				!is_gone(remote),
		) ?? null
	);
}

/** Whether the sandbox `name` exists and is not being deleted. */
export async function sandbox_exists(
	api: DockerCloudApi,
	name: string,
) {
	return (await find(api, name)) !== null;
}

/** Waits until the sandbox is running or stopped, not on its way. */
async function settled(
	api: DockerCloudApi,
	remote: Remote,
	timeout_ms: number,
	poll_ms: number,
	signal?: AbortSignal,
) {
	const until = Date.now() + timeout_ms;
	let current = remote;

	for (;;) {
		const { status } = current;

		if (status === 'running' || status === 'stopped') return current;

		if (status === 'failed' || status === 'deleting')
			throw new Error(`Sandbox ${status}: ${current.name}`);

		if (Date.now() > until)
			throw new Error(
				`Sandbox still ${status ?? 'unknown'} after ${timeout_ms / 1000} s: ${current.name}`,
			);

		await wait(poll_ms, signal);

		const next = await api.get(current.name);

		if (!next) throw new Error(`Sandbox gone: ${current.name}`);
		current = next.remote;
	}
}

function create_body(
	name: string,
	settings: CreateSettings,
): DockerJson {
	if (!settings.image)
		throw new Error(
			'Docker Cloud needs an image: Sandbox images (F2).',
		);

	const size = docker_cloud_sizes[settings.size];
	const network_policy = network_policies(settings.network);

	const body = {
		displayName: display_name(name),
		imageRef: settings.image,
		resources: { cpus: size.cpus, memoryMib: size.memory_mib },
		labels: {
			[docker_scope_label]: scope,
			[docker_name_label]: name,
			...session_label(settings.session),
		},
		features: {
			timeouts: {
				timeout: `${settings.longest_life_seconds}s`,
				onTimeout: 'stop',
			},
		},
	};

	// Open sends none: Docker's own default access applies.
	return network_policy.length
		? { ...body, networkPolicies: network_policy }
		: body;
}

/**
 * The sandbox `name`, running: found and started if it was stopped, or
 * created.
 */
export async function ensure_running(
	api: DockerCloudApi,
	name: string,
	settings: CreateSettings,
	poll_ms: number,
	signal?: AbortSignal,
) {
	let remote = await find(api, name);

	if (remote) {
		remote = await settled(
			api,
			remote,
			settle_timeout_ms,
			poll_ms,
			signal,
		);

		if (remote.status === 'stopped') {
			const current = await api.get(remote.name);

			const started = await api.start(
				remote.name,
				current?.etag ?? null,
			);

			remote = await settled(
				api,
				started ?? { ...remote, status: 'starting' },
				settle_timeout_ms,
				poll_ms,
				signal,
			);
		}
	} else {
		// Another open of the same name may have created it first.
		const made =
			(await api.create(create_body(name, settings))) ??
			(await find(api, name));

		if (!made) throw new Error(`Sandbox create failed: ${name}`);

		// A first create pulls the image, which can take minutes.
		remote = await settled(
			api,
			made,
			create_timeout_ms,
			poll_ms,
			signal,
		);
	}

	if (remote.status !== 'running')
		throw new Error(`Sandbox did not start: ${remote.name}`);

	return remote;
}

/** Stops the sandbox if it is running. */
export async function stop_sandbox(
	api: DockerCloudApi,
	remote_name: string,
) {
	const current = await api.get(remote_name);

	if (current?.remote.status !== 'running') return;

	await api.stop(remote_name, current.etag);
}

/** Deletes the sandbox `name`; nothing when it is already gone. */
export async function remove_sandbox(
	api: DockerCloudApi,
	name: string,
	poll_ms: number,
) {
	let last = '';

	for (let attempt = 1; attempt <= delete_attempts; attempt++) {
		try {
			const found = await find(api, name);

			if (!found) return;

			const current = await api.get(found.name);

			if (!current || is_gone(current.remote)) return;

			await api.remove(found.name, current.etag);

			return;
		} catch (cause) {
			last = cause instanceof Error ? cause.message : String(cause);
			await wait(attempt * poll_ms);
		}
	}

	throw new Error(
		`Sandbox delete failed after ${delete_attempts} tries: ${last}`,
	);
}

/** svarness's sandboxes on the account. */
export async function listed_sandboxes(api: DockerCloudApi) {
	return (await api.list()).flatMap((remote) => {
		const name = remote.labels[docker_name_label];

		return remote.labels[docker_scope_label] === scope &&
			name &&
			!is_gone(remote)
			? [listed_session(name, remote.labels)]
			: [];
	});
}
