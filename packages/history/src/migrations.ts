import { read_sql, type Migration } from '@svarness/sqlite';

const session_pins = read_sql(
	new URL('./migrations/004-session-pins.sql', import.meta.url),
);

const session_agents = read_sql(
	new URL('./migrations/006-session-agents.sql', import.meta.url),
);

const agent_call = read_sql(
	new URL('./migrations/007-agent-call.sql', import.meta.url),
);

const session_title_source = read_sql(
	new URL(
		'./migrations/005-session-title-source.sql',
		import.meta.url,
	),
);

const panel_hidden = read_sql(
	new URL('./migrations/008-panel-hidden.sql', import.meta.url),
);

const mailbox_schema = read_sql(
	new URL('./migrations/010-mailbox.sql', import.meta.url),
);

const agent_descendants = read_sql(
	new URL('./migrations/011-agent-descendants.sql', import.meta.url),
);

export const history_schema =
	read_sql(new URL('./schema.sql', import.meta.url)) +
	mailbox_schema +
	agent_descendants;

export const migrations: Migration[] = [
	{ version: 4, sql: session_pins },
	{ version: 5, sql: session_title_source },
	{ version: 6, sql: session_agents },
	{ version: 7, sql: agent_call },
	{ version: 8, sql: panel_hidden },
	{
		version: 9,
		sql: read_sql(
			new URL('./migrations/009-model.sql', import.meta.url),
		),
	},
	{ version: 10, sql: mailbox_schema },
	{ version: 11, sql: agent_descendants },
];
