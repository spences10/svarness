// Upgrades from version N-1 to N, oldest first. schema.sql is always the full
// current schema for new databases, so a migration must leave an upgraded
// database with the same sqlite_schema. To add one, bump the version in
// open_history, add `migrations/00N-name.sql`, and list it here:
//
//   import add_thing from './migrations/004-add-thing.sql' with { type: 'text' };
//   { version: 4, sql: add_thing },
//
// Images and compactions on user messages live in messages.parts_json, so
// they needed none.
import type { Migration } from '@svarness/sqlite';
import session_pins from './migrations/004-session-pins.sql' with { type: 'text' };
import session_agents from './migrations/006-session-agents.sql' with { type: 'text' };
import agent_call from './migrations/007-agent-call.sql' with { type: 'text' };
import session_title_source from './migrations/005-session-title-source.sql' with { type: 'text' };

import panel_hidden from './migrations/008-panel-hidden.sql' with { type: 'text' };

export const migrations: Migration[] = [
	{ version: 4, sql: session_pins },
	{ version: 5, sql: session_title_source },
	{ version: 6, sql: session_agents },
	{ version: 7, sql: agent_call },
	{ version: 8, sql: panel_hidden },
];
