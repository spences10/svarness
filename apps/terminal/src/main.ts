import type { Conversation, ContextStore } from '@svarness/core';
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
import { realpath } from 'node:fs/promises';
import { render } from 'opentui-svelte';
import App from './app.svelte';
import { parse_launch, usage } from './args';
import { create_demo } from './demo';
import {
	extension_ports,
	offline_extensions,
	web_extensions,
} from './extensions';
import {
	bind_live_services,
	open_conversation,
	open_live_model,
} from './live-model';
import { local_ports, local_sources } from './local-ports';
import { log_redactor, prune_events } from './observe';
import { move_policy_settings } from './policy-settings';
import { history_recall } from './recall';
import { set_link_root } from './markdown-text';
import {
	bind_session_services,
	type SessionStores,
} from './session-services.svelte';
import { track_ended_agents } from './ended-agents.svelte';
import { gated_context, Settings } from './settings.svelte';
import { open_session_stores } from './open-stores';
import { create_usage_source } from './usage-source.svelte';
import { route_warnings } from './warnings';

// Retention is best effort.
function purge_old_context(stores: SessionStores, workspace: string) {
	prune_events(stores);

	try {
		stores.context.purge(workspace, 7 * 24 * 60 * 60 * 1000);
	} catch {
		/* ignore */
	}
}

// The kitty keyboard protocol reports Ctrl+Enter apart from Enter.
// It also reports key repeat and release, which hold-to-talk needs.
const kitty_keyboard = { useKittyKeyboard: { events: true } };

// What to say at startup: a credential file or policy file problem.
function auth_notice(
	error: string | undefined,
	settings: Pick<Settings, 'policy'>,
) {
	const policy = settings.policy().error;

	return (
		[
			error && `${error} Environment API keys still work.`,
			policy &&
				`Guardrails policy not loaded, so the model's tools are off: ${policy} /guardrails shows it.`,
		]
			.filter(Boolean)
			.join(' ') || undefined
	);
}

// The settings and stores of this workspace; closes the database if opening fails.
function open_state(
	db: ReturnType<typeof open_database>,
	workspace: string,
	access: ModelAccess | undefined,
	live: typeof import('@svarness/model') | undefined,
) {
	try {
		const store = open_settings(db);
		move_policy_settings(store, user_policy_path());
		const settings = new Settings(store, workspace, access);

		const stores = open_session_stores(
			db,
			() => settings.auto_name === 'on',
			log_redactor(live, access),
		);

		purge_old_context(stores, workspace);

		return { settings, stores };
	} catch (error) {
		db.close();
		throw error;
	}
}

// The model's file tools, following the guardrails policy files for
// `cwd`; closes the database if they cannot open. The offline demo has
// its own tools and keeps the shipped policy.
function open_tools(
	cwd: string,
	settings: Settings,
	db: ReturnType<typeof open_database>,
) {
	settings.policy = policy_source(policy_files(cwd));

	return create_workspace_tools(cwd, {
		guardrails: () => settings.guardrails,
	}).then(
		// Coding rules are checked before each change.
		(tools) => ({
			...tools,
			writer: rule_writer(tools.writer, () => settings.policy()),
		}),
		(error) => {
			db.close();
			throw error;
		},
	);
}

// Resolves when the renderer has closed, however it was closed.
async function until_closed(
	renderer: Awaited<ReturnType<typeof render>>['renderer'],
) {
	if (!renderer.isDestroyed)
		await new Promise<void>((end) => renderer.once('destroy', end));
	await renderer.closed;
}

async function main() {
	const launch = parse_launch(
		process.argv.slice(2),
		process.env.INIT_CWD || process.cwd(),
	);

	if (launch.kind === 'help') return console.log(usage);

	if (launch.kind === 'smoke')
		return (await import('./smoke')).smoke();

	const demo =
		launch.kind === 'demo' ? await create_demo() : undefined;

	// The command-line choices of a live session.
	const flags = launch.kind === 'live' ? launch : undefined;

	try {
		const cwd = await realpath(flags?.cwd ?? demo!.cwd);

		// Checks and fixes the credential file's permissions on every start.
		const live = demo ? undefined : await import('@svarness/model');
		const access = await live?.open_model_access();
		const db = open_database();
		const workspace = demo ? 'offline-demo' : cwd;
		set_link_root(cwd);

		const { settings, stores } = open_state(
			db,
			workspace,
			access,
			live,
		);

		const tools =
			demo?.tools ?? (await open_tools(cwd, settings, db));

		const check = flags ? flags.check : demo!.check;

		if (check) settings.set('check', describe_command(check));

		const opened =
			live &&
			open_live_model(live, cwd, tools, settings, access!, flags);

		const slots = opened ? opened.extensions : offline_extensions();

		let sidecar: (() => ContextStore) | undefined;
		let current: (() => string) | undefined;

		// The usage source needs the session services, which need the conversation.
		const sources = local_sources(cwd, tools, settings);

		const conversation: Conversation = open_conversation(
			opened,
			{
				model: demo?.model ?? opened!.model,
				writer: tools.writer,
				...local_ports(cwd, settings),
				mode: flags?.ask ? 'ask' : settings.edit_mode,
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

		try {
			demo?.bind(conversation);

			const session = bind_session_services(
				conversation,
				stores,
				workspace,
				tools,
				{ settings, themes, extensions: web_extensions(slots) },
			);

			sidecar = session.context;
			current = () => session.services.current_session();

			if (opened) bind_live_services(session, opened, conversation);
			track_ended_agents(session.services, stores.history, workspace);
			sources.push(
				create_usage_source(conversation, session.services),
			);

			try {
				const { renderer } = await render(App, {
					renderer: kitty_keyboard,
					props: {
						conversation,
						services: session.services,
						settings,
						cwd,
						mode: demo ? 'Offline demo' : 'Live',
						models: access,
						extensions: slots,
						startup_notice: auth_notice(access?.auth_error, settings),
						welcome: demo?.welcome,
						earlier_prompts: () =>
							stores.history.prompts(
								workspace,
								session.services.current_session(),
							),
					},
				});

				await until_closed(renderer);
			} finally {
				session.dispose();
			}
		} finally {
			conversation.dispose();
			db.close();
			await access?.close();
		}
	} finally {
		await demo?.cleanup();
	}
}

// Stderr must not paint over the screen the renderer owns.
route_warnings();

try {
	await main();
} catch (error) {
	console.error(
		error instanceof Error ? error.message : String(error),
	);
	process.exitCode = 1;
}
