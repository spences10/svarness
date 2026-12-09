// The agents panel and an agent's view, as both screens word them. The
// keys they name work in both.

export const agents_title_text = 'Agents';
export const transcript_missing_text = 'Agent transcript not found.';
export const untitled_session_text = 'Untitled session';

export const agent_snapshot_text = (name: string, status: string) =>
	`Agent ${name} · ${status} · read-only`;

export const no_agents_text =
	'No agents yet. The model starts them with agent_spawn.';

// The panel's key line while it has the keys.
export const agent_select_hint_text =
	'↑↓ choose · Enter open · x stop · Esc back to the composer';

// Named in the key line while agents are listed.
export const agent_panel_hint_text = '↓ agents';

// The key line while an agent's conversation shows.
export const agent_view_hint_text =
	'Enter sends to the agent · ↓ agents · Esc coordinator · ^C quit';

// What an agent of a session that has ended shows as its status.
export const agent_ended_status_text = 'ended';

// The key line while the panel has the keys and an ended agent is chosen:
// no x, an ended agent cannot be stopped.
export const agent_select_ended_hint_text =
	'↑↓ choose · Enter open · h hide · Esc back to the composer';

// The key line while an ended agent's transcript shows.
export const agent_ended_view_hint_text =
	'Ended, read-only · ↓ agents · Esc coordinator · ^C quit';

// Added to the review keys while the review waits for an agent.
export const review_open_agent_text = 'O open agent';

// The marker over the transcript while an agent's conversation shows.
export const viewing_agent_text = (
	name: string,
	status: string,
	ended = false,
) =>
	`Agent ${name} · ${status}${ended ? ' · read-only' : ''} · Esc returns to the coordinator`;

// The composer's title while the composer sends to an agent.
export const messaging_agent_text = (name: string, status: string) =>
	`To agent ${name} · ${status}`;

// The composer's title while an ended agent's transcript shows.
export const messaging_ended_agent_text = (name: string) =>
	`Agent ${name} ended · read-only`;

export const agent_unknown_text = (name: string) =>
	`There is no agent named ${name}.`;

export const agent_finished_text = (name: string, status: string) =>
	`Agent ${name} is ${status}; it cannot be messaged.`;

export const agent_ended_text = (name: string) =>
	`Agent ${name} ended with its session; it is read-only and cannot be messaged or stopped.`;

export const agent_opened_text = (name: string) =>
	`Opened agent ${name}.`;

export const agents_usage_text = 'Usage: /agents [name]';
