// Upgrades from version N-1 to N, oldest first. schema.sql is always the full
// current schema for new databases, so a migration must leave an upgraded
// database with the same sqlite_schema. To add one, bump the version in
// open_history, add `migrations/00N-name.sql`, and list it here:
//
//   const add_thing = read_sql(new URL('./migrations/004-add-thing.sql', import.meta.url));
//   { version: 4, sql: add_thing },
//
// Images and compactions on user messages live in messages.parts_json, so
// they needed none.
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
];
