// When a queued message goes, as the queue list in either app words it.
import type { QueueKind } from '@svarness/core';

export const after_reply_text = 'after the reply';

export const queue_when = (kind: QueueKind) =>
	kind === 'steer' ? 'next tool step' : after_reply_text;
