import type { KeyEvent } from 'opentui-svelte/core';

export function extension_key(event: KeyEvent) {
	const { name, ctrl, meta, shift } = event;
	let kind = event.eventType;

	if (kind === 'press' && event.repeated) kind = 'repeat';

	return { name, ctrl, meta, shift, kind };
}
