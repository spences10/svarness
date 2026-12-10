// Docker Cloud Sandboxes: each agent gets a microVM at Docker, reached
// with `fetch` over Docker's HTTP API (api.ts), no SDK. Needs a Docker
// Agentic Platform subscription and an access token made with Cloud
// Sandboxes access. Ported from werker's docker-cloud adapter (MIT).
import { check_script, run_script } from '../../files.ts';
import type { Sandbox, SandboxProvider } from '../../types.ts';
import type { ProviderOptions, SandboxSize } from '../index.ts';
import {
	docker_cloud_api,
	type DockerCloudApi,
	type Endpoint,
	type Fetch,
} from './api.ts';
import { run_in_sandbox, upload } from './exec.ts';
import {
	ensure_running,
	listed_sandboxes,
	sandbox_exists,
	remove_sandbox,
	stop_sandbox,
	type DockerCloudSize,
} from './sandboxes.ts';
import type { Remote } from './wire.ts';

/** Docker stops a sandbox this long after it starts, unless told less. */
export const default_longest_life_ms = 24 * 60 * 60 * 1000;

/** Where the repository goes in each sandbox. */
const sandbox_root = '/work';

/** The Sandbox size setting's CPU counts as Docker's sizes. */
const docker_sizes = {
	default: 'micro',
	'1': 'micro',
	'2': 'small',
	'4': 'medium',
	'8': 'large',
} as const satisfies Record<SandboxSize, DockerCloudSize>;

/**
 * `key` is `<Docker ID>:<access token>`: every call fails without it,
 * with a message saying so, and it is never logged nor put in an error.
 * `image` is required: Docker Cloud has no default image, so Sandbox
 * images (F2) must list one; the image probe checks it for `git` and
 * `tar`, which the hand-in runs inside the sandbox.
 * `size` default: 1 CPU, 2 GiB. Docker stops
 * a sandbox `longest_life_ms` after it starts (default 24 h).
 * `network`: open sends no policy, so Docker's default access applies;
 * none and allowed sites are sent as a `denyAll` network policy on
 * create (sandboxes.ts), and a site Docker cannot keep fails the open.
 */
export type DockerCloudProviderOptions = ProviderOptions & {
	/** Tests pass their own. Default: `fetch`. */
	fetch?: Fetch;
	/** How often to check a sandbox on its way to running. */
	poll_ms?: number;
};

function open_sandbox(
	api: DockerCloudApi,
	name: string,
	first: { remote: Remote; endpoint: Endpoint },
	start: () => Promise<Remote>,
	poll_ms: number,
): Sandbox {
	let ready: Promise<Endpoint> | undefined = Promise.resolve(
		first.endpoint,
	);

	/** The sandbox's endpoint, started again after a stop. */
	const endpoint = () => {
		ready ??= start()
			.then((remote) => api.endpoint(remote))
			.catch((cause: unknown) => {
				ready = undefined;
				throw cause;
			});

		return ready;
	};

	const sandbox: Sandbox = {
		name,
		root: sandbox_root,
		shell: async (command, options) =>
			run_in_sandbox(
				await endpoint(),
				sandbox_root,
				command,
				options,
			),
		async read_file(path, max_bytes, signal) {
			const absolute = path.startsWith('/')
				? path
				: `${sandbox_root}/${path}`;

			const resolved = (
				await run_script(
					sandbox,
					check_script,
					[sandbox_root, absolute, String(max_bytes)],
					signal,
					new Map([
						[
							5,
							'Expected a regular file, not a symlink or special file.',
						],
						[
							6,
							`Size limit is ${max_bytes} bytes; select a smaller file.`,
						],
					]),
				)
			).trim();

			const content = await (await endpoint()).file(resolved);

			// It may have grown since it was checked.
			if (content.length > max_bytes)
				throw new Error(
					`Size limit is ${max_bytes} bytes; select a smaller file.`,
				);

			return { path: resolved, content };
		},
		upload: async (path, content, signal) =>
			upload(await endpoint(), path, content, signal),
		download: async (path) => (await endpoint()).file(path),
		async stop() {
			const current = await ready?.catch(() => undefined);

			ready = undefined;

			if (current) await stop_sandbox(api, first.remote.name);
		},
		async destroy() {
			await ready?.catch(() => {});
			ready = undefined;
			await remove_sandbox(api, name, poll_ms);
		},
	};

	return sandbox;
}

export function create_docker_cloud_provider(
	options: DockerCloudProviderOptions,
): SandboxProvider {
	const api = docker_cloud_api({
		key: options.key,
		fetch: options.fetch ?? fetch,
	});

	const poll_ms = options.poll_ms ?? 1000;

	const settings = {
		image: options.image,
		session: options.session,
		size: docker_sizes[options.size ?? 'default'],
		network: options.network,
		longest_life_seconds: Math.ceil(
			(options.longest_life_ms ?? default_longest_life_ms) / 1000,
		),
	} as const;

	const running = (name: string, signal?: AbortSignal) =>
		ensure_running(api, name, settings, poll_ms, signal);

	async function open(name: string, signal?: AbortSignal) {
		const remote = await running(name, signal);
		const endpoint = api.endpoint(remote);
		const made = await endpoint.exec(['mkdir', '-p', sandbox_root]);

		if (made.exit_code !== 0)
			throw new Error(
				`Sandbox ${name} has no ${sandbox_root}: ${made.stderr.trim()}`,
			);

		return open_sandbox(
			api,
			name,
			{ remote, endpoint },
			() => running(name),
			poll_ms,
		);
	}

	return {
		id: 'docker-cloud',
		open,
		list: () => listed_sandboxes(api),
		exists: (name) => sandbox_exists(api, name),
		remove: (name) => remove_sandbox(api, name, poll_ms),
	};
}
