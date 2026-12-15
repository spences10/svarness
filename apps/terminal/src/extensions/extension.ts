import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import type {
	ExtensionComposer,
	ExtensionPrompt,
} from '@svarness/domain/extension-api';
import type { Theme } from '@svarness/presentation';
import type { Component } from 'svelte';
import * as v from 'valibot';
import Prompt from './prompt.svelte';

// Terminal services used to build handler contexts. Renderables never cross
// the registration boundary, even for bundled extensions.
export type ExtensionHost = {
	draft?(signal?: AbortSignal): ExtensionComposer | undefined;
	main?(): boolean;
	report: (message: string) => void;
	open_agents?: (name?: string) => void;
	conversation?: () => { chat: Conversation; services?: AppServices };
	open_panel: (panel: ExtensionPanel) => {
		close(): void;
		waiting(): boolean;
	};
};

export type PanelProps = {
	theme: Theme;
	onclose: (message?: string, failed?: boolean) => void;
};

export type ExtensionPanel = {
	component: Component<PanelProps>;
	props: object;
};

export function extension_panel<P extends object>(
	component: Component<P & PanelProps>,
	props: P,
): ExtensionPanel {
	// SAFETY: the app renders it with `props` and PanelProps, which is P & PanelProps.
	return { component: component as Component<PanelProps>, props };
}

// Snapshot data from JS extensions before queueing it. A later mutation
// must not turn a masked field into a plain one or break the renderer.
const optional_text = v.optional(v.string());

const panel_text = {
	title: v.string(),
	text: optional_text,
	detail: optional_text,
	footer: optional_text,
	error: optional_text,
};

const prompt_spec = v.variant('kind', [
	v.object({ ...panel_text, kind: v.literal('busy') }),
	v.object({
		...panel_text,
		kind: v.picklist(['input', 'secret']),
		value: optional_text,
		placeholder: optional_text,
		allow_empty: v.optional(v.boolean()),
	}),
	v.object({
		...panel_text,
		kind: v.literal('pick'),
		empty: optional_text,
		options: v.array(
			v.object({
				id: v.string(),
				label: v.string(),
				description: optional_text,
			}),
		),
	}),
]);

// A panel can be removed while queued or closed while visible. A private
// handle ensures an abort only ever affects the prompt that created it.
export function prompt_user(
	open: ExtensionHost['open_panel'],
	spec: ExtensionPrompt,
	signal: AbortSignal,
): Promise<string | undefined> {
	if (signal.aborted) return Promise.resolve(undefined);

	return new Promise((resolve) => {
		const abort = () => answer();

		function answer(value?: string) {
			signal.removeEventListener('abort', abort);
			panel.close();
			resolve(value);
		}

		const parsed = v.safeParse(prompt_spec, spec);

		if (!parsed.success) throw new Error('Invalid extension panel.');

		const panel = open(
			extension_panel(Prompt, { spec: parsed.output, answer }),
		);

		signal.addEventListener('abort', abort, { once: true });
	});
}
