// Runs inside a view's sandboxed frame. It has no network (the frame's CSP
// is default-src 'none') and an opaque origin. It waits for the page to send
// the data, renders the view and reports its height.
import View from 'sth:view';
import { mount, unmount } from 'svelte';
import Frame from './Frame.svelte';
import { parse_render, type SizeMessage } from './protocol';

let current: ReturnType<typeof mount> | undefined;
let last = -1;

function report() {
	const height = Math.ceil(
		document.documentElement.getBoundingClientRect().height,
	);
	if (height === last) return;
	last = height;
	const message: SizeMessage = { type: 'size', height };
	// The frame's origin is opaque and the page's is not known here; the
	// message holds nothing but a number.
	parent.postMessage(message, '*');
}

addEventListener('message', (event) => {
	if (parent === window || event.source !== parent) return;
	const message = parse_render(event.data);
	if (!message) return;
	const root = document.documentElement;
	for (const [name, value] of Object.entries(message.theme_vars))
		root.style.setProperty(name, value);
	if (current) void unmount(current);
	current = mount(Frame, {
		target: document.body,
		props: { View, data: message.data },
	});
	report();
});

new ResizeObserver(report).observe(document.documentElement);
