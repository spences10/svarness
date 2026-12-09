// When a queued message goes, as the queue list in either app words it.
import type { QueueKind } from '@svarness/core';
import {
	after_reply_text,
	next_tool_step_text,
} from './wording/index.ts';

export const queue_when = (kind: QueueKind) =>
	kind === 'steer' ? next_tool_step_text : after_reply_text;
