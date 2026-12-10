import type { KeyHandler } from '@svarness/ui';
import { keystroke_from_dom } from '@svarness/view';
import { onMount } from 'svelte';

// Whether a key typed here belongs to the field and not to the open panel:
// the composer and every text field except an Input primitive.
function owned_by_field(target: EventTarget | null) {
	if (!(target instanceof HTMLElement)) return false;

	if (target.isContentEditable) return true;

	if (target.hasAttribute('data-input')) return false;

	return ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName);
}

// The page's on_key (packages/ui/src/primitives.ts): a keydown listener on the
// window for as long as the component that asked lives. A panel is mounted
// only while it is the open one, so only it hears the keys.
export function on_key(handler: KeyHandler): void {
	onMount(() => {
		const listen = (event: KeyboardEvent) => {
			if (
				event.defaultPrevented ||
				event.isComposing ||
				owned_by_field(event.target)
			)
				return;

			const key = keystroke_from_dom(event);

			if (key && handler(key)) {
				event.preventDefault();
				event.stopPropagation();
			}
		};

		window.addEventListener('keydown', listen);

		return () => window.removeEventListener('keydown', listen);
	});
}
