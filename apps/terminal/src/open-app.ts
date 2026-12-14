// One app: its database, settings, tools, model and extensions, with the
// conversation and services over them, drawn in the terminal. /reload opens
// one again on the same renderer, so the terminal the reader is in stays.

import { track_ended_agents } from '@svarness/app/agent/ended-agents.svelte';
import type { parse_launch } from '@svarness/app/args';
import { bind_dashboard } from '@svarness/app/dashboard';
import type { create_demo } from '@svarness/app/demo';
import {
	local_ports,
	local_sources,
} from '@svarness/app/local-ports';
import { header_label } from '@svarness/app/model-choices';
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
import { Settings } from '@svarness/app/settings/settings.svelte';
import { database_view } from '@svarness/app/settings/storage-fields';
import { gated_context } from '@svarness/app/settings/turn-settings';
import {
	prune_old_sessions,
	storage_services,
	type StorageServices,
} from '@svarness/app/storage';
import { create_usage_source } from '@svarness/app/usage-source.svelte';
import type { ContextStore } from '@svarness/core';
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
	web_extensions,
} from './extensions/index.ts';
import {
	bind_live_services,
	open_conversation,
	open_live_model,
} from './live-model.ts';
import Reloading from './reloading.svelte';
import { twin_launcher } from './twin.ts';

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

// The command-line choices of a live session.
type Flags = Extract<
	ReturnType<typeof parse_launch>,
	{ kind: 'live' }
>;

// What an app is opened with; /reload opens the next one with the same.
export type OpenInput = {
	cwd: string;
	demo?: Awaited<ReturnType<typeof create_demo>>;
	live?: typeof import('@svarness/model');
	flags?: Flags;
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
	// The session the app is in, so /reload opens it again.
	session(): ReloadSession;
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
	live: typeof import('@svarness/model') | undefined,
	resume: string | undefined,
) {
	const settings = new Settings(
		open_settings(db),
		workspace,
		access,
		live?.env_selection(),
	);

	const stores = open_session_stores(
		db,
		() => settings.auto_name === 'on',
		log_redactor(live, access),
		{
			days: Number(settings.retention_days),
			events: Number(settings.retention_events),
		},
	);

	purge_old_context(stores, workspace);

	// The session /reload reopens is in use, however long ago it was saved.
	prune_old_sessions(
		db,
		stores,
		{
			session_days: Number(settings.session_days),
			undo_days: Number(settings.undo_days),
		},
		resume ? [{ workspace, id: resume }] : [],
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
	resume?: ReloadSession;
};

// Ended agents come from history; a running agent shows its live status.
function track_agents(
	services: Parameters<typeof track_ended_agents>[0],
	stores: SessionStores,
	workspace: string,
	live: Built['live'],
) {
	track_ended_agents(
		services,
		stores.history,
		workspace,
		(id, name) => live?.agent_sessions.saves?.saved_status(id, name),
	);
}

// Independent browser applications. Neither binds a port until its command runs.
function bind_browsers(
	{ stores, settings, workspace, tools, access }: Built,
	conversation: ReturnType<typeof open_conversation>,
	slots: ReturnType<typeof offline_extensions>,
	run_label: string,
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
		twin_launcher({
			settings,
			extensions: web_extensions(slots),
			run: { settings, models: access },
			model_name: () => header_label(access, settings, run_label),
		}),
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
	const {
		input,
		workspace,
		tools,
		settings,
		stores,
		live,
		access,
		storage,
		database,
		resume,
	} = built;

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

	const { session, stop_dashboard } = bind_browsers(
		built,
		conversation,
		slots,
		run_label,
	);

	const { services } = session;
	services.storage = storage;

	sidecar = session.context;
	current = () => services.current_session();

	if (live) bind_live_services(session, live, conversation);

	track_agents(services, stores, workspace, live);
	sources.push(create_usage_source(conversation, services));

	const app = { database, services, conversation };
	const carried = reopen_session(resume, stores.history, app);

	const props: AppProps = {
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
	};

	const disconnect = connect_peers(slots, workspace, services);

	return {
		props,
		session: () => capture_reload(app),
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

// Opens one app and draws it: in `input.renderer` when /reload keeps it, in a
// new one otherwise. A failure closes everything it opened and hands the
// terminal back.
export async function open_app({
	resume,
	...input
}: OpenInput): Promise<OpenApp> {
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
			input.live,
			resume?.id,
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

		const app = start_app({
			input,
			workspace,
			tools,
			settings,
			stores,
			live,
			access,
			storage: storage_services(db, location, stores),
			database: location.path,
			resume,
		});

		opened.push(() => app.close());

		// The app replaces the screen that said it was coming.
		await input.cover?.unmount();

		const mounted = await render(App, {
			renderer: input.renderer ?? terminal_options,
			props: app.props,
		});

		opened.push(mounted.unmount);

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
