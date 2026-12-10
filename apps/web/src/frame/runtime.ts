// Runs inside a view's sandboxed frame. It has no network (the frame's CSP
// is default-src 'none') and an opaque origin. Built once, it holds Svelte,
// @svarness/ui and the page's primitives; the view's own script follows it in
// the same <script> and hands over its component (see ../views.ts). It then
// waits for the page to send the data, renders the view and reports its
// height.
import * as ui from '@svarness/ui';
import Callout from '@svarness/ui/view-callout.svelte';
import Chart from '@svarness/ui/view-chart.svelte';
import Cut from '@svarness/ui/view-cut.svelte';
import Link from '@svarness/ui/view-link.svelte';
import Progress from '@svarness/ui/view-progress.svelte';
import Tree from '@svarness/ui/view-tree.svelte';
import { view_modules } from '@svarness/views/link';
import * as runtime from '@svarness/views/runtime';
import { mount, unmount, type Component } from 'svelte';
import 'svelte/internal/disclose-version';
import 'svelte/internal/init-operations';
import * as svelte_client from 'svelte/internal/client';
import Frame from './frame.svelte';
import { frame_modules, frame_start } from './modules.ts';
import { parse_render, type SizeMessage } from './protocol.ts';

const modules: Record<
	(typeof frame_modules)[number],
	Record<string, unknown>
> = {
	'svelte/internal/client': svelte_client,
	'svelte/internal/disclose-version': {},
	'svelte/internal/init-operations': {},
	'@svarness/ui': ui,
	'@svarness/ui/view-callout.svelte': { default: Callout },
	'@svarness/ui/view-chart.svelte': { default: Chart },
	'@svarness/ui/view-tree.svelte': { default: Tree },
	'@svarness/ui/view-progress.svelte': { default: Progress },
	'@svarness/ui/view-link.svelte': { default: Link },
	'@svarness/ui/view-cut.svelte': { default: Cut },
	'@svarness/views/runtime': runtime,
};

(globalThis as Record<symbol, unknown>)[view_modules] = modules;

function start(view_component: Component<{ data: unknown }>) {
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
			props: { view_component, data: message.data },
		});
		report();
	});

	new ResizeObserver(report).observe(document.documentElement);
}

(globalThis as Record<symbol, unknown>)[Symbol.for(frame_start)] =
	start;
