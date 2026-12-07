import { open_context } from '@svarness/context';
import {
	Conversation,
	type ContextStore,
	type WidgetSource,
} from '@svarness/core';
import { open_history } from '@svarness/history';
import {
	create_local_sources,
	create_workspace_tools,
	describe_command,
} from '@svarness/local';
import { open_settings } from '@svarness/settings';
import { open_database } from '@svarness/sqlite';
import { open_telemetry } from '@svarness/telemetry';
import { themes } from '@svarness/view';
import { realpath } from 'node:fs/promises';
import { render } from 'opentui-svelte';
import App from './app.svelte';
import { parse_launch, usage } from './args';
import { create_demo } from './demo';
import { offline_extensions, web_extensions } from './extensions';
import { bind_live_services, open_live_model } from './live-model';
import { local_ports } from './local-ports';
import { set_link_root } from './markdown-text';
import {
	bind_session_services,
	type SessionStores,
} from './session-services.svelte';
import { gated_context, Settings } from './settings.svelte';
import { create_usage_source } from './usage-source.svelte';
import { route_warnings } from './warnings';

// Retention is best effort.
function purge_old_context(stores: SessionStores, workspace: string) {
	try {
		stores.context.purge(workspace, 7 * 24 * 60 * 60 * 1000);
	} catch {
		/* ignore */
	}
}

// The kitty keyboard protocol reports Ctrl+Enter apart from Enter.
// It also reports key repeat and release, which hold-to-talk needs.
const kitty_keyboard = { useKittyKeyboard: { events: true } };

function auth_notice(error: string | undefined) {
	return error
		? `${error} Environment API keys still work.`
		: undefined;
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

	try {
		const cwd = await realpath(
			launch.kind === 'live' ? launch.cwd : demo!.cwd,
		);

		// Checks and fixes the credential file's permissions on every start.
		const live = demo ? undefined : await import('@svarness/model');
		const access = await live?.open_model_access();
		const db = open_database();
		const workspace = demo ? 'offline-demo' : cwd;
		set_link_root(cwd);
		let settings: Settings, stores: SessionStores;

		try {
			settings = new Settings(open_settings(db), workspace, access);
			stores = {
				history: open_history(db),
				telemetry: open_telemetry(db),
				context: open_context(db),
			};
		} catch (error) {
			db.close();
			throw error;
		}

		const tools =
			demo?.tools ??
			(await create_workspace_tools(cwd, {
				guardrails: () => settings.guardrails,
			}).catch((error) => {
				db.close();
				throw error;
			}));

		purge_old_context(stores, workspace);

		const check = launch.kind === 'live' ? launch.check : demo!.check;

		if (check) settings.set('check', describe_command(check));

		const opened =
			live && open_live_model(live, cwd, tools, settings, access!);

		const model = demo?.model ?? opened!.model;

		const slots = opened ? opened.extensions : offline_extensions();

		let sidecar: (() => ContextStore) | undefined;

		// The usage source needs the session services, which need the conversation.
		const sources: WidgetSource[] = create_local_sources({
			cwd,
			read: tools.read,
			denied: tools.denied,
			check: () => settings.check_argv,
		});

		const conversation = new Conversation({
			model,
			writer: tools.writer,
			...local_ports(cwd, settings),
			mode:
				launch.kind === 'live' && launch.ask
					? 'ask'
					: settings.edit_mode,
			...settings.turn_options,
			context: gated_context(settings, () => sidecar?.()),
			sources,
			views: { run: tools.view_script },
		});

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

			if (opened)
				bind_live_services(session.services, opened, conversation);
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
						startup_notice: auth_notice(access?.auth_error),
						welcome: demo?.welcome,
						earlier_prompts: () =>
							stores.history.prompts(
								workspace,
								session.services.current_session(),
							),
					},
				});

				if (!renderer.isDestroyed)
					await new Promise<void>((end) =>
						renderer.once('destroy', end),
					);
				await renderer.closed;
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
