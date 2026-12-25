import type { Composer } from '@svarness/app/composer/controller.svelte';
import { external_edit } from '@svarness/app/composer/external-editor';
import { searchable_prompts } from '@svarness/app/composer/prompt-history';
import type { Feedback } from '@svarness/app/feedback.svelte';
import type { AppServices } from '@svarness/app/services';
import type { Conversation } from '@svarness/core';
import type { ExtensionPrompt } from '@svarness/domain/harness-api';
import { getRenderer } from 'opentui-svelte';
import type {
	KeyEvent,
	TextareaRenderable,
} from 'opentui-svelte/core';
import { onDestroy } from 'svelte';
import {
	prompt_user,
	type ExtensionHost,
} from '../extensions/extension.ts';

type PickOption = Extract<
	ExtensionPrompt,
	{ kind: 'pick' }
>['options'][number];

function summary(text: string) {
	return text.trim().replace(/\s+/g, ' ');
}

export function composer_tools(host: {
	composer: Composer;
	feedback: Feedback;
	input: () => TextareaRenderable;
	services(): AppServices | undefined;
	shown(): Conversation;
	prompts(): readonly string[];
	open: ExtensionHost['open_panel'];
	copy(text: string): Promise<void>;
}) {
	const { composer, feedback, input } = host;
	const renderer = getRenderer();
	const lifetime = new AbortController();
	onDestroy(() => lifetime.abort());
	let expanded = $state(false);
	let preview = $state(false);

	const ask = (spec: ExtensionPrompt) =>
		prompt_user(host.open, spec, lifetime.signal);

	async function choose<T>(
		title: string,
		values: readonly T[],
		describe: (value: T) => Omit<PickOption, 'id'>,
	) {
		const id = await ask({
			kind: 'pick',
			title,
			options: values.map((value, index) => ({
				id: String(index),
				...describe(value),
			})),
		});

		if (id !== undefined) return values[Number(id)];
	}

	async function run(action: string) {
		const current = host.shown();
		const services = host.services();
		const session = services?.current_session();
		const library = services?.library;
		const original = composer.draft;

		const valid = () =>
			!lifetime.signal.aborted &&
			current === host.shown() &&
			session === host.services()?.current_session() &&
			composer.draft === original;

		const selected = renderer.getSelection()?.getSelectedText();

		if (action === 'tools') {
			const choice = await ask({
				kind: 'pick',
				title: 'Composer',
				options: [
					{
						id: 'preview',
						label: preview ? 'Hide preview' : 'Preview message',
						description: 'Alt+P',
					},
					{
						id: 'expand',
						label: expanded ? 'Shrink composer' : 'Expand composer',
						description: 'Alt+M',
					},
					...(composer.has_pastes
						? [{ id: 'paste', label: 'Expand pasted text' }]
						: []),
					{
						id: 'search',
						label: 'Search previous prompts',
						description: 'Ctrl+R',
					},
					{
						id: 'quote',
						label: selected ? 'Quote selection' : 'Quote a message',
						description: 'Alt+Q',
					},
					{ id: 'copy', label: 'Copy message as Markdown' },
					{
						id: 'external',
						label: 'Edit in external editor',
						description: 'Alt+E',
					},
					...(composer.stashed
						? [
								{
									id: 'restore',
									label: original
										? 'Swap with stashed draft'
										: 'Restore stashed draft',
								},
							]
						: original
							? [{ id: 'stash', label: 'Stash draft' }]
							: []),
					...(library
						? [
								{
									id: 'save',
									label: 'Save draft',
									description: 'Ctrl+S',
								},
								{ id: 'load', label: 'Open saved draft' },
								{ id: 'snippet', label: 'Save as snippet' },
								{ id: 'insert', label: 'Insert snippet' },
								{
									id: 'delete',
									label: 'Delete saved draft or snippet',
								},
							]
						: []),
				],
			});

			if (!choice || !valid()) return;
			action = choice;
		}

		if (action === 'expand') expanded = !expanded;
		else if (action === 'preview') preview = !preview;
		else if (action === 'paste') composer.expand_pastes();
		else if (action === 'stash') composer.stash();
		else if (action === 'restore') composer.restore_stash();
		else if (action === 'external') {
			const before = composer.expanded_draft;
			const edited = await external_edit(before, renderer);

			if (valid() && before !== edited) composer.edit_draft(edited);
		} else if (action === 'copy' || action === 'quote') {
			const copy = action === 'copy';

			const text =
				(!copy && selected) ||
				(
					await choose(
						copy ? 'Copy original Markdown' : 'Quote a message',
						current.display_messages
							.filter((m) => m.text.trim())
							.reverse(),
						(m) => ({
							label: `${m.role}: ${summary(m.text)}`,
							search: m.text,
						}),
					)
				)?.text;

			if (!text || !valid()) return;

			if (copy) return host.copy(text);
			renderer.clearSelection();

			const prefix =
				composer.caret && original[composer.caret - 1] !== '\n'
					? '\n'
					: '';

			input().insertText(
				prefix + text.trimEnd().replace(/^/gm, '> ') + '\n\n',
			);
		} else if (action === 'search') {
			const text = await choose(
				'Search prompts   Enter to edit',
				searchable_prompts(host.prompts()),
				(text) => ({ label: summary(text), search: text }),
			);

			if (text && valid()) replace(text);
		} else if (library) {
			if (action === 'save' || action === 'snippet') {
				const kind = action === 'save' ? 'draft' : 'snippet';

				if (!original.trim())
					return feedback.fail('Type something to save first.');

				const name = (
					await ask({
						kind: 'input',
						title: `Save ${kind}`,
						placeholder: 'Name',
						text:
							kind === 'snippet'
								? 'Save the text to .svarness/snippets/<name>.md'
								: 'Workspace text only. Recipients and images are not saved.',
					})
				)?.trim();

				if (!name || !valid()) return;

				const existing = library
					.list(kind)
					.find((item) => item.name === name);

				if (existing) {
					const verb =
						existing.scope === 'personal'
							? 'Override for this project'
							: 'Replace';

					if (!(await confirm(`${verb} ${kind} “${name}”?`, verb)))
						return;
				}

				if (!valid()) return;
				library.save({
					kind,
					name,
					text: composer.expanded_draft,
					caret: composer.expanded_caret,
				});
				feedback.notice = `Saved ${kind}: ${name}`;
			} else {
				const items = library.list(
					action === 'delete'
						? undefined
						: action === 'load'
							? 'draft'
							: 'snippet',
				);

				const item = await choose(
					action === 'delete'
						? 'Delete saved text'
						: action === 'load'
							? 'Open saved draft'
							: 'Insert snippet',
					items,
					(item) => {
						const { name, text, scope, kind } = item;

						return {
							label: name,
							description: `${scope ?? kind}: ${summary(text)}`,
							search: text,
						};
					},
				);

				if (!item || !valid()) return;

				if (action === 'delete') {
					if (
						(await confirm(
							`Delete ${item.scope ? item.scope + ' ' : ''}${item.kind} “${item.name}”?`,
							'Delete',
						)) &&
						valid()
					)
						library.remove(item);
				} else if (action === 'insert') input().insertText(item.text);
				else {
					replace(item.text, item.caret);
					feedback.notice =
						'Restored text only. Select any recipient again.';
				}
			}
		}
	}

	function replace(text: string, caret?: number) {
		if (composer.draft && !composer.stashed) composer.stash();
		composer.replace_draft(text, caret);
	}

	async function confirm(title: string, label: string) {
		return (
			(await ask({
				kind: 'pick',
				title,
				options: [
					{ id: 'cancel', label: 'Cancel' },
					{ id: 'yes', label },
				],
			})) === 'yes'
		);
	}

	function key(event: KeyEvent) {
		if (event.shift || (event.ctrl && event.meta)) return false;
		let action: string | undefined;

		if (event.ctrl) {
			if (event.name === 'g' && !composer.completions.visible)
				action = 'tools';

			if (event.name === 'r') action = 'search';

			if (event.name === 's' && host.services()?.library)
				action = 'save';
		} else if (event.meta) {
			if (event.name === 'p') action = 'preview';

			if (event.name === 'm') action = 'expand';

			if (event.name === 'q') action = 'quote';

			if (event.name === 'e') action = 'external';
		} else if (
			event.name === 'escape' &&
			!composer.completions.visible &&
			(preview || expanded)
		) {
			if (preview) preview = false;
			else expanded = false;

			return true;
		}

		if (!action) return false;

		if (!event.repeated)
			void run(action).catch((error) =>
				feedback.fail(error instanceof Error ? error : String(error)),
			);

		return true;
	}

	return {
		key,
		get preview() {
			return preview;
		},
		get expanded() {
			return expanded;
		},
	};
}
