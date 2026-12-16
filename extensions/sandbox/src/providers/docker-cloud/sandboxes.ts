import type { SandboxNetwork } from '../../types.ts';
import { listed_session, session_label } from '../session-label.ts';
import type { DockerCloudApi, DockerJson } from './api.ts';
import { check_docker_sites, docker_sites } from './sites.ts';
import type { Remote } from './wire.ts';

export const docker_scope_label = 'svarness.scope';
export const docker_name_label = 'svarness.name';
const scope = 'svarness';

export const display_name = (name: string) => `${scope}-${name}`;

export const docker_cloud_sizes = {
	micro: { cpus: 1, memory_mib: 2048 },
	small: { cpus: 2, memory_mib: 4096 },
	medium: { cpus: 4, memory_mib: 8192 },
	large: { cpus: 8, memory_mib: 16_384 },
	xl: { cpus: 16, memory_mib: 32_768 },
} as const;

export type DockerCloudSize = keyof typeof docker_cloud_sizes;

export type CreateSettings = {
	image: string | undefined;
	session?: string;
	size: DockerCloudSize;
	longest_life_seconds: number;
	network?: SandboxNetwork;
};

export function network_policies(
	network: SandboxNetwork = 'open',
): DockerJson[] {
	if (network === 'open') return [];

	const sites = network === 'none' ? [] : docker_sites(network.allow);
	const reason = check_docker_sites(sites);

	if (reason)
		throw new Error(
			`Docker Cloud cannot keep Sandbox sites: ${reason}.`,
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

export async function sandbox_exists(
	api: DockerCloudApi,
	name: string,
) {
	return (await find(api, name)) !== null;
}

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

	return network_policy.length
		? { ...body, networkPolicies: network_policy }
		: body;
}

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
		const made =
			(await api.create(create_body(name, settings))) ??
			(await find(api, name));

		if (!made) throw new Error(`Sandbox create failed: ${name}`);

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

export async function stop_sandbox(
	api: DockerCloudApi,
	remote_name: string,
) {
	const current = await api.get(remote_name);

	if (current?.remote.status !== 'running') return;

	await api.stop(remote_name, current.etag);
}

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
