import { Settings } from '@svarness/app/settings/settings.svelte';
import { open_test_session } from '@svarness/app/test/session';
import { run_call } from '@svarness/model';
import { onTestFinished } from 'vite-plus/test';
import { agents, start_extensions } from '../extensions/index.ts';
import { test_models } from './settings.ts';

export async function recorded_team() {
	const { chat, session, close, stores } = open_test_session();

	const { services } = session;
	const access = await test_models();
	const settings = new Settings();

	const extensions = start_extensions(
		{ cwd: services.workspace, auth_path: access.auth_path },
		[agents],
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
			coordinator: chat,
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
