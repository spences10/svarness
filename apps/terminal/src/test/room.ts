import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import { run_call } from '@svarness/model';
import { onTestFinished } from 'vite-plus/test';
import {
	agents,
	collaboration,
	connect_rooms,
	start_extensions,
} from '../extensions/index.ts';
import { render_extension } from './extensions.ts';
import { test_models } from './settings.ts';

export async function recorded_team(rooms?: {
	enabled: boolean;
	database?: string;
}) {
	const { chat, session, close, stores } = open_test_session(
		undefined,
		undefined,
		undefined,
		rooms?.database,
	);

	const { services } = session;
	const access = await test_models();
	const settings = new Settings();

	const extensions = start_extensions(
		{ cwd: services.workspace, auth_path: access.auth_path },
		rooms?.enabled ? [agents, collaboration] : [agents],
	);

	const { user, questions } = extensions;
	const slot = extensions.team!;
	let turns = 0;

	const model = {
		async reply() {
			turns++;
		},
	};

	const record = {
		stores,
		workspace: services.workspace,
		session: () => services.current_session(),
	};

	const start = () =>
		slot.start(record, {
			open: () => model,
			settings,
			access,
			questions,
			parent: { model },
			coordinator: rooms ? undefined : chat,
			sandboxes: undefined,
		});

	start();
	slot.attach(services);
	session.on_saved(() => slot.saves?.saved_coordinator());

	const command = {
		chat,
		settings,
		session: record.session,
		team: slot,
		run_call,
	};

	user.command_host = command;
	user.session_signal = () => services.session_signal!();
	let closed = false;

	function dispose() {
		if (closed) return;
		closed = true;
		slot.peers?.close();
		user.found.dispose();
		close();
	}

	onTestFinished(dispose);
	await user.ready;

	return {
		chat,
		services,
		extensions,
		stores,
		slot,
		dispose,
		start,
		turns: () => turns,
	};
}

export async function room_host(enabled = true, database?: string) {
	const host = await recorded_team({ enabled, database });
	const { extensions, services, slot, stores, chat } = host;
	const store = stores.open_rooms!();
	connect_rooms(extensions, services, () => store);

	return {
		...host,
		store,
		get saves() {
			return slot.saves!;
		},
		get team() {
			return slot.team!;
		},
		connect: () => slot.connect(chat, services),
		render: (width: number) =>
			render_extension(extensions, width, true, host),
		room: async (args: string) => {
			const result = await extensions.user.run('room', args);

			return result.kind === 'message' ? result.text : '';
		},
	};
}
