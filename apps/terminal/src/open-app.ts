// One app: its database, settings, tools, model and extensions, with the
// conversation and services over them, drawn in the terminal. /reload opens
// one again on the same renderer, so the terminal the reader is in stays.

import type { ContextStore } from '@svarness/core';
import {
	create_workspace_tools,
	describe_command,
	policy_files,
	policy_source,
	rule_writer,
	user_policy_path,
} from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { themes } from '@svarness/view';
import { render } from 'opentui-svelte';
import type { AppProps } from './app-props.ts';
import App from './app.svelte';
import type { parse_launch } from './args.ts';
import type { create_demo } from './demo.ts';
import { track_ended_agents } from './ended-agents.svelte.ts';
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
import { local_ports, local_sources } from './local-ports.ts';
import { log_redactor, prune_events } from './observe.ts';
import { open_session_stores } from './open-stores.ts';
import { move_policy_settings } from './policy-settings.ts';
import { header_label } from './model-choices.ts';
import { history_recall } from './recall.ts';
import { reopen_session } from './reload.ts';
import Reloading from './reloading.svelte';
import {
	bind_session_services,
	type SessionStores,
} from './session-services.svelte.ts';
import { Settings } from './settings.svelte.ts';
import { gated_context } from './turn-settings.ts';
import { create_usage_source } from './usage-source.svelte.ts';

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
const terminal_options = {
	useKittyKeyboard: { events: true },
	kittyImageTransport: 'zlib',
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
	resume?: string;
	// What says the app is being built again, drawn until it is.
	cover?: Cover;
};

// One app drawing in the terminal, and how to close it again.
export type OpenApp = {
	renderer: Mounted['renderer'];
	// The session the app is in, so /reload opens it again.
	session(): string;
	// Unmounts what it drew and closes what it opened.
	close(): Promise<void>;
};

// What to say at startup: that /reload carried the session over, and any
// credential file or policy file problem.
function startup_message(
	carried: boolean | undefined,
	access: ModelAccess | undefined,
	settings: Pick<Settings, 'policy'>,
) {
	const policy = settings.policy().error;

	const text = [
		access?.auth_error &&
			`${access.auth_error} Environment API keys still work.`,
		policy &&
			`Guardrails policy not loaded, so the model's tools are off: ${policy} /guardrails shows it.`,
	]
		.filter(Boolean)
		.join(' ');

	return { restored: carried, text };
}

// Retention is best effort.
function purge_old_context(stores: SessionStores, workspace: string) {
	prune_events(stores);

	try {
		stores.context.purge(workspace, 7 * 24 * 60 * 60 * 1000);
	} catch {
		/* ignore */
	}
}

// The settings and stores of this workspace, with the check from the command
// line, which wins over the saved one.
function open_state(
	db: ReturnType<typeof open_database>,
	workspace: string,
	access: ModelAccess | undefined,
	live: typeof import('@svarness/model') | undefined,
	check: string[] | undefined,
) {
	const store = open_settings(db);

	move_policy_settings(store, user_policy_path());
	const settings = new Settings(store, workspace, access);

	const stores = open_session_stores(
		db,
		() => settings.auto_name === 'on',
		log_redactor(live, access),
	);

	if (check) settings.set('check', describe_command(check));

	purge_old_context(stores, workspace);

	return { settings, stores };
}

// The model's file tools, following the guardrails policy files for `cwd`.
// The offline demo has its own tools and keeps the shipped policy.
function open_tools(cwd: string, settings: Settings) {
	settings.policy = policy_source(policy_files(cwd));

	return create_workspace_tools(cwd, {
		guardrails: () => settings.guardrails,
	}).then(
		// Coding rules are checked before each change.
		(tools) => ({
			...tools,
			writer: rule_writer(tools.writer, () => settings.policy()),
		}),
	);
}

type Built = {
	input: OpenInput;
	workspace: string;
	tools: Awaited<ReturnType<typeof create_workspace_tools>>;
	settings: Settings;
	stores: SessionStores;
	live: ReturnType<typeof open_live_model> | undefined;
	access: ModelAccess | undefined;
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

// The conversation and services of one app, and what its component shows.
function start_app({
	input,
	workspace,
	tools,
	settings,
	stores,
	live,
	access,
}: Built) {
	let sidecar: (() => ContextStore) | undefined;
	let current: (() => string) | undefined;
	const slots = live ? live.extensions : offline_extensions();
	const run_label = input.demo ? 'Offline demo' : 'Live';
	const sources = local_sources(input.cwd, tools, settings);

	const conversation = open_conversation(
		live,
		{
			model: input.demo?.model ?? live!.model,
			writer: tools.writer,
			...local_ports(input.cwd, settings),
			mode: input.flags?.ask ? 'ask' : settings.edit_mode,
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

	input.demo?.bind(conversation);

	const session = bind_session_services(
		conversation,
		stores,
		workspace,
		tools,
		{
			settings,
			themes,
			extensions: web_extensions(slots),
			model_name: () => header_label(access, settings, run_label),
		},
	);

	sidecar = session.context;
	current = () => session.services.current_session();

	if (live) bind_live_services(session, live, conversation);

	track_agents(session.services, stores, workspace, live);
	sources.push(create_usage_source(conversation, session.services));

	// /reload opened the session it was in, and the app says so.
	const carried = reopen_session(
		input.resume,
		stores.history,
		session.services,
		workspace,
	);

	const props: AppProps = {
		conversation,
		services: session.services,
		settings,
		cwd: input.cwd,
		mode: run_label,
		models: access,
		extensions: slots,
		startup_notice: startup_message(carried, access, settings),
		welcome: input.demo?.welcome,
		earlier_prompts: () =>
			stores.history.prompts(
				workspace,
				session.services.current_session(),
			),
	};

	const disconnect = connect_peers(
		slots,
		workspace,
		session.services,
	);

	return {
		props,
		session: () => session.services.current_session(),
		close() {
			disconnect?.();
			session.dispose();
			conversation.dispose();
		},
	};
}

// Opens one app and draws it: in `input.renderer` when /reload keeps it, in a
// new one otherwise. A failure closes everything it opened and hands the
// terminal back.
export async function open_app(input: OpenInput): Promise<OpenApp> {
	const opened: (() => void | Promise<void>)[] = [];

	// Closes what was opened, newest first; one close failing does not stop
	// the rest.
	const close = async () => {
		for (const one of opened.splice(0).reverse()) {
			try {
				await one();
			} catch {
				// A close that fails is not a start that fails.
			}
		}
	};

	try {
		const access =
			input.live && (await input.live.open_model_access());

		if (access) opened.push(() => access.close());

		const db = open_database();
		const workspace = input.demo ? 'offline-demo' : input.cwd;

		opened.push(() => db.close());

		const { settings, stores } = open_state(
			db,
			workspace,
			access,
			input.live,
			input.flags?.check ?? input.demo?.check,
		);

		const tools =
			input.demo?.tools ?? (await open_tools(input.cwd, settings));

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
		await close();

		// The terminal was the app's: hand it back before failing.
		if (input.renderer && !input.renderer.isDestroyed)
			input.renderer.destroy();

		throw error;
	}
}
