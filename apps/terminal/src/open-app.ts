// One app: its database, settings, tools, model and extensions, with the
// conversation and services over them, drawn in the terminal. /reload opens
// one again on the same renderer, so the terminal the reader is in stays.

import { track_ended_agents } from '@svarness/app/agent/ended-agents.svelte';
import type { LiveLaunch } from '@svarness/app/args';
import { bind_dashboard } from '@svarness/app/dashboard';
import type { create_demo } from '@svarness/app/demo';
import {
	local_ports,
	local_sources,
} from '@svarness/app/local-ports';
import { log_redactor, prune_events } from '@svarness/app/observe';
import { open_session_stores } from '@svarness/app/open-stores';
import { history_recall } from '@svarness/app/recall';
import {
	capture_reload,
	reopen_session,
	type ReloadSession,
} from '@svarness/app/reload';
import {
	bind_session_services,
	type SessionStores,
} from '@svarness/app/session-services.svelte';
import { apply_launch_model } from '@svarness/app/settings/launch-model';
import { Settings } from '@svarness/app/settings/settings.svelte';
import { database_view } from '@svarness/app/settings/storage-fields';
import { gated_context } from '@svarness/app/settings/turn-settings';
import {
	prune_old_sessions,
	storage_services,
	type StorageServices,
} from '@svarness/app/storage';
import { create_usage_source } from '@svarness/app/usage-source.svelte';
import type { ContextStore } from '@svarness/domain';
import { create_workspace_tools } from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import { open_settings } from '@svarness/settings';
import { database_location, open_database } from '@svarness/sqlite';
import { render } from 'opentui-svelte';
import type { AppProps } from './app-props.ts';
import App from './app.svelte';
import {
	connect_peers,
	extension_ports,
	offline_extensions,
} from './extensions/index.ts';
import {
	bind_live_services,
	open_conversation,
	open_live_model,
} from './live-model.ts';
import Reloading from './reloading.svelte';
import { sync_terminal_background } from './terminal-background.svelte.ts';

// What the app is drawn into; /reload draws into the same one again.
type Mounted = Awaited<ReturnType<typeof render>>;

// A screen drawn in place of the app while it is built again, and how to take
// it away once the app is drawn.
export type Cover = { unmount(): Promise<void> };

// Draws the reloading screen, which stays until the app it waits for is drawn.
export async function draw_cover(
	renderer: Mounted['renderer'],
): Promise<Cover> {
	const drawn = await render(Reloading, { renderer });

	// Wait for a painted frame, so the screen is up before the app that
	// replaces it is built; a renderer that never paints does not hold it up.
	await Promise.race([
		new Promise<void>((painted) => {
			renderer.once('frame', () => painted());
			renderer.requestRender();
		}),
		new Promise<void>((later) => setTimeout(later, 250)),
	]);

	return { unmount: () => drawn.unmount() };
}

// The kitty keyboard protocol reports Ctrl+Enter apart from Enter.
// It also reports key repeat and release, which hold-to-talk needs.
// Images (the splash) are sent compressed: a frame is about a fortieth
// of the size, so the splash's animation keeps its pace.
// Ctrl+C is the app's: the first press says to press again (footer.svelte).
const terminal_options = {
	useKittyKeyboard: { events: true },
	kittyImageTransport: 'zlib',
	exitOnCtrlC: false,
} as const;

// What an app is opened with; /reload opens the next one with the same.
export type OpenInput = {
	cwd: string;
	demo?: Awaited<ReturnType<typeof create_demo>>;
	live?: typeof import('@svarness/model');
	flags?: LiveLaunch;
	// --no-session keeps history and telemetry in memory across /reload.
	memory?: ReturnType<typeof open_database>;
	// The renderer /reload keeps, so the app is drawn in the same terminal.
	renderer?: Mounted['renderer'];
	// The session /reload was in, to open again.
	resume?: ReloadSession;
	// What says the app is being built again, drawn until it is.
	cover?: Cover;
};

// One app drawing in the terminal, and how to close it again.
export type OpenApp = {
	renderer: Mounted['renderer'];
	// /reload reopens this session; on exit only saved sessions get a hint.
	session(): ReloadSession & { resumable: boolean };
	// Unmounts what it drew and closes what it opened.
	close(): Promise<void>;
};

// What to say at startup: that /reload carried the session over, and any
// credential file problem.
const startup_message = (
	carried: boolean | undefined,
	access: ModelAccess | undefined,
) => ({
	restored: carried,
	text: access?.auth_error
		? `${access.auth_error} Environment API keys still work.`
		: '',
});

// Retention is best effort.
function purge_old_context(stores: SessionStores, workspace: string) {
	prune_events(stores);

	try {
		stores.context.purge(workspace, 7 * 24 * 60 * 60 * 1000);
	} catch {
		/* ignore */
	}
}

// The settings and stores of this workspace.
function open_state(
	db: ReturnType<typeof open_database>,
	workspace: string,
	access: ModelAccess | undefined,
	{ live, flags, memory, resume }: OpenInput,
) {
	const settings = new Settings(
		open_settings(db),
		workspace,
		access,
		flags?.model ? undefined : live?.env_selection(),
	);

	const stores = open_session_stores(
		memory ?? db,
		() => !flags?.print && settings.auto_name === 'on',
		log_redactor(live, access),
		{
			days: Number(settings.retention_days),
			events: Number(settings.retention_events),
		},
	);

	purge_old_context(stores, workspace);

	// Protect an explicit --resume just like the session carried by /reload.
	const keep = resume?.id ?? flags?.resume;
	prune_old_sessions(
		memory ?? db,
		stores,
		{
			session_days: Number(settings.session_days),
			undo_days: Number(settings.undo_days),
		},
		keep && keep !== true ? [{ workspace, id: keep }] : [],
	);

	return { settings, stores };
}

type Built = {
	input: OpenInput;
	workspace: string;
	tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	settings: Settings;
	stores: SessionStores;
	live: ReturnType<typeof open_live_model> | undefined;
	access: ModelAccess | undefined;
	storage: StorageServices;
	database: string;
};

// The dashboard binds a port only when /observability opens it.
function bind_services(
	{ stores, settings, workspace, tools }: Built,
	conversation: ReturnType<typeof open_conversation>,
) {
	const session_stores = {
		...stores,
		session_model: settings.session_model,
	};

	const session = bind_session_services(
		conversation,
		session_stores,
		workspace,
		tools,
	);

	const stop_dashboard = bind_dashboard(
		conversation,
		session.services,
		session_stores,
		async (readers) => {
			const { start_dashboard } =
				await import('@svarness/web/dashboard');

			return start_dashboard(readers, settings);
		},
	);

	return { session, stop_dashboard };
}

// The conversation and services of one app, and what its component shows.
function start_app(built: Built) {
	const { input, workspace, tools, settings, stores, live, access } =
		built;

	let sidecar: (() => ContextStore) | undefined;
	let current: (() => string) | undefined;
	const slots = live ? live.extensions : offline_extensions();
	const run_label = input.demo ? 'Offline demo' : 'Live';
	const sources = local_sources(input.cwd, tools);

	const conversation = open_conversation(
		live,
		{
			model: input.demo?.model ?? live!.model,
			redact: log_redactor(input.live, access),
			writer: tools.writer,
			...local_ports(input.cwd, settings),
			...settings.turn_options,
			context: gated_context(settings, () => sidecar?.()),
			sources,
			views: { run: tools.view_script },
			recall: history_recall(stores.history, workspace, () =>
				current?.(),
			),
			...extension_ports(slots),
		},
		{ stores, workspace, session: () => current?.() },
	);

	const { session, stop_dashboard } = bind_services(
		built,
		conversation,
	);

	const { services } = session;
	services.storage = built.storage;

	sidecar = session.context;
	current = () => services.current_session();

	if (live) bind_live_services(session, live);

	track_ended_agents(
		services,
		stores.history,
		workspace,
		(id, name) => live?.team?.saves?.saved_status(id, name),
	);
	sources.push(create_usage_source(conversation, services));

	const app = { database: built.database, services, conversation };
	const carried = reopen_session(input.resume, stores.history, app);

	const props = {
		conversation,
		services,
		settings,
		cwd: input.cwd,
		mode: run_label,
		models: access,
		extensions: slots,
		startup_notice: startup_message(carried, access),
		welcome: input.demo?.welcome,
		earlier_prompts: () =>
			stores.history.prompts(workspace, services.current_session()),
	} satisfies AppProps;

	const disconnect = input.flags?.print
		? undefined
		: connect_peers(slots, workspace, services);

	return {
		props,
		session: () => ({
			...capture_reload(app),
			resumable:
				!!live &&
				built.database !== ':memory:' &&
				(!!conversation.messages.length ||
					!!services.session_name?.()),
		}),
		close() {
			try {
				stop_dashboard();
				session.dispose();
			} finally {
				conversation.dispose();
				disconnect?.();
			}
		},
	};
}

// Close newest first. A failed save must reach stderr, but must not
// prevent the database and provider connections from closing.
async function close_all(opened: (() => void | Promise<void>)[]) {
	const errors: string[] = [];

	for (const one of opened.splice(0).reverse()) {
		try {
			await one();
		} catch (error) {
			errors.push(
				error instanceof Error ? error.message : String(error),
			);
		}
	}

	if (errors.length) throw new Error(errors.join('\n'));
}

// The terminal and --print share the conversation, tools and session stores.
export async function open_runtime(input: OpenInput) {
	const { resume, flags, memory } = input;
	const opened: (() => void | Promise<void>)[] = [];
	const close = () => close_all(opened);

	try {
		const access =
			input.live && (await input.live.open_model_access());

		if (access) opened.push(() => access.close());

		const location = database_location();
		const db = open_database(location.path);
		const workspace = input.demo ? 'offline-demo' : input.cwd;

		opened.push(() => db.close());

		const { settings, stores } = open_state(
			db,
			workspace,
			access,
			input,
		);

		settings.use_database(database_view(location));

		const tools =
			input.demo?.tools ?? (await create_workspace_tools(input.cwd));

		const live =
			input.live &&
			open_live_model(
				input.live,
				input.cwd,
				tools,
				settings,
				access!,
				input.flags,
			);

		if (live) opened.push(() => live.extensions.user.found.dispose());

		const storage = memory
			? { ...location, path: memory.filename }
			: location;

		const app = start_app({
			input,
			workspace,
			tools,
			settings,
			stores,
			live,
			access,
			storage: storage_services(memory ?? db, storage, stores),
			database: storage.path,
		});

		opened.push(() => app.close());

		if (!resume && flags && access) {
			if (flags.resume && flags.resume !== true)
				app.props.services.resume_session(flags.resume);
			apply_launch_model(settings, access, flags);
		}

		return { ...app, close };
	} catch (error) {
		await close();
		throw error;
	}
}

// Let the terminal answer startup questions before sending a prompt or
// opening another panel. A prompt is always text, even if it starts with /.
export async function initial_input(
	{
		conversation,
		extensions,
	}: Awaited<ReturnType<typeof open_runtime>>['props'],
	{ resume, prompt }: LiveLaunch,
) {
	if (resume !== true && !prompt) return;
	const { questions, user } = extensions;

	while (questions.pending) {
		await new Promise<void>((resolve) => {
			const stop = questions.listen(() => {
				stop();
				resolve();
			});
		});
	}

	await user.ready;

	if (user.found.signal.aborted) return;

	if (resume === true) conversation.enqueue('/resume', [], 'command');
	else if (prompt) conversation.enqueue(prompt);
}

export async function open_app(input: OpenInput): Promise<OpenApp> {
	const opened: (() => void | Promise<void>)[] = [];
	const close = () => close_all(opened);

	try {
		const app = await open_runtime(input);
		opened.push(app.close);
		// The app replaces the screen that said it was coming.
		await input.cover?.unmount();

		const mounted = await render(App, {
			renderer: input.renderer ?? terminal_options,
			props: app.props,
		});

		opened.push(mounted.unmount);

		if (process.stdout.isTTY)
			opened.push(
				sync_terminal_background(
					mounted.renderer,
					app.props.settings,
				),
			);

		if (!input.resume && input.flags)
			void initial_input(app.props, input.flags);

		return {
			renderer: mounted.renderer,
			session: app.session,
			close,
		};
	} catch (error) {
		try {
			await close();
		} finally {
			// The terminal was the app's: hand it back before failing.
			if (input.renderer && !input.renderer.isDestroyed)
				input.renderer.destroy();
		}

		throw error;
	}
}
