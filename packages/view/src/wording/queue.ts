// When a queued message goes, as the queue list in either app words it.

export const after_reply_text = 'after the reply';

export const next_tool_step_text = 'next tool step';

// Under the queue. `key` is the key that also takes the last item back into
// the composer, where the app has one.
export const queue_hint = (key: string) =>
	`Queued · ${key ? key + ' or ' : ''}click edits · × removes`;
