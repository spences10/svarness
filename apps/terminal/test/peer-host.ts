// Independent test process: stdin drives local user turns; only the Unix
// channel carries letters between these conversations.
import { open_session_stores } from '@svarness/app/open-stores';
import { bind_session_services } from '@svarness/app/session-services.svelte';
import { Conversation } from '@svarness/core';
import { default_auth_path } from '@svarness/model/auth-file';
import { open_database } from '@svarness/sqlite';
import { createInterface } from 'node:readline';
import * as v from 'valibot';
import {
	connect_peers,
	extension_ports,
	start_extensions,
} from '../src/extensions/index.ts';

const cwd = process.argv[2];
const db = open_database(':memory:');

const slots = start_extensions({
	cwd,
	auth_path: default_auth_path(),
});

const request = v.strictObject({
	tool: v.string(),
	to: v.optional(v.string()),
	text: v.optional(v.string()),
});

const chat = new Conversation({
	...extension_ports(slots),
	model: {
		async reply({ extra_tools, messages, signal, on_event }) {
			const { tool, ...args } = v.parse(
				request,
				JSON.parse(messages.at(-1)!.text),
			);

			const result = await extra_tools!
				.find((t) => t.name === tool)!
				.run(args, signal);

			on_event({ type: 'text', delta: JSON.stringify(result) });
		},
	},
});

const unused = async () => {
	throw new Error('Unexpected workspace tool');
};

const session = bind_session_services(
	chat,
	open_session_stores(
		db,
		() => false,
		(s) => s,
	),
	cwd,
	{ list_files: unused, codemode: unused, read: unused },
);

const { services } = session;
const close = connect_peers(slots, cwd, services);

services.rename_session('same name');

console.log(services.current_session());

try {
	for await (const line of createInterface({
		input: process.stdin,
	})) {
		if (line === 'new') {
			services.new_session();
			console.log(services.current_session());
		} else if (line === 'state')
			console.log(
				JSON.stringify({
					notice: services.peer_notice?.(),
					turns: chat.turns.length,
					name: services.session_name?.(),
					phase: chat.phase,
				}),
			);
		else {
			await chat.send(line);
			console.log(chat.messages.at(-1)?.text.trim());
		}
	}
} finally {
	close?.();
	session.dispose();
	chat.dispose();
	db.close();
}
