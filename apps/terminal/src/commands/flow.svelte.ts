import type { LiveLaunch } from '@svarness/app/args';
import {
	command_of,
	commands_now,
	type Choice,
} from '@svarness/app/commands/commands';
import { setup_command } from '@svarness/app/commands/provider-commands';
import { rewind_flow } from '@svarness/app/commands/rewind-flow';
import {
	run_command,
	type SlashResult,
} from '@svarness/app/commands/run';
import type { Composer } from '@svarness/app/composer/controller.svelte';
import { Feedback } from '@svarness/app/feedback.svelte';
import { HistoryFlow } from '@svarness/app/history/flow.svelte';
import { PickFlow } from '@svarness/app/pick-panel/pick-flow.svelte';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import type { RewindChoice } from '@svarness/presentation';
import type { TextareaRenderable } from 'opentui-svelte/core';
import type { AppPanel, AppProps } from '../app-props.ts';
import type { use_composer } from '../extensions/composer.ts';
import type { ExtensionRuntime } from '../extensions/index.ts';
import type { ScrollWatch } from '../scroll-watch.svelte.ts';

type CommandHost = {
	chat: () => AppProps['conversation'];
	services: () => AppProps['services'];
	models: () => AppProps['models'];
	settings: () => Settings;
	input: () => TextareaRenderable;
	composer: () => Composer;
	field: () => ReturnType<typeof use_composer>;
	scroll: ScrollWatch;
};

export class TerminalCommands {
	readonly #host: CommandHost;
	readonly feedback = new Feedback();
	readonly history: HistoryFlow;
	readonly pick: PickFlow;
	panel = $state.raw<AppPanel>();
	#after_login?: () => void;

	constructor(host: CommandHost) {
		this.#host = host;
		this.history = new HistoryFlow({
			services: host.services,
			close: this.close,
		});
		this.pick = new PickFlow({
			settings: host.settings,
			models: host.models,
			show: this.show,
			report: this.report,
			notice: (text) => (this.feedback.notice = text),
			logout: (id) => void this.run('/logout ' + id, ''),
		});
	}

	show = (next?: AppPanel) => (this.panel = next);
	report = (message: string) => this.feedback.fail(message);

	close = (message?: string, failed?: boolean) => {
		this.#after_login = undefined;
		this.show();
		this.feedback.closed(message, failed);
	};

	async start(
		{ resume, prompt }: LiveLaunch,
		{ questions, user }: ExtensionRuntime,
	) {
		while (questions.pending) {
			await new Promise<void>((resolve) => {
				const stop = questions.listen(() => {
					stop();
					resolve();
				});
			});
		}

		await user.ready;

		if (user.found.signal.aborted) return;

		if (resume === true)
			this.#host.chat().enqueue('/resume', [], 'command');
		else await this.#setup(prompt);
	}

	#setup(prompt?: string, signed_in = false) {
		const models = this.#host.models();
		const settings = this.#host.settings();

		const send = () => {
			if (prompt) this.#host.chat().enqueue(prompt);
		};

		if (!models) return;

		return this.feedback.working('Checking model', async () => {
			const result = await setup_command(settings, models, signed_in);

			if (this.#host.input().isDestroyed) return;

			if (!result) return send();

			if (result.kind === 'login')
				this.#after_login = () => void this.#setup(prompt, true);

			await this.#present(result, send);
		});
	}

	logged_in = (message: string) => {
		const next = this.#after_login;
		this.close(message);
		next?.();
	};

	readonly #skills = $derived.by(() => {
		const { composer, services } = this.#host;

		if (composer().completions.commands || this.panel === 'help')
			return services()?.agent_info?.().skills;
	});

	readonly listed = $derived.by(() => {
		const { chat, field } = this.#host;

		return commands_now(
			chat().phase === 'idle',
			field().mounted.commands,
			this.#skills,
		);
	});

	choose = (option: Choice) => {
		const original = this.#host.input().plainText;
		this.show();

		if (option.takes_args)
			this.#host.composer().complete_command(option);
		else void this.run(option.label, original);
	};

	run = async (text: string, original: string) => {
		const { settings, services, models, input, composer } =
			this.#host;

		const current = this.#host.chat();
		const field = this.#host.field();
		const { mounted } = field;
		const clear = field.command(original);
		this.feedback.clear();

		if (
			current.phase !== 'idle' &&
			command_of(text, mounted.commands).changes
		) {
			current.enqueue(text, [], 'command', composer().back.take());
			clear();

			return;
		}

		await this.feedback.working(
			'Running command',
			async () => {
				const result = await run_command(
					text,
					current,
					settings(),
					services(),
					models(),
					mounted,
				);

				if (input().isDestroyed) return;
				clear();
				await this.#present(result);
			},
			() => (composer().dismissed = original),
		);
	};

	#present(result: SlashResult, selected?: () => void) {
		if ('after' in result) result.after?.();

		switch (result.kind) {
			case 'done':
				return;
			case 'message':
				this.feedback.notice = result.text;

				return this.#host.scroll.show_notice(result.text);
			case 'pick': {
				const { pick: kind, title, options } = result;
				this.pick.open({
					kind,
					title,
					options,
					back: false,
					selected,
				});

				return;
			}

			case 'history':
				this.history.sessions = result.options;
		}

		this.show(result.kind);
	}

	rewind = async (turn_index: number, action: RewindChoice) => {
		const { chat, services, input, composer, scroll } = this.#host;
		this.show();
		await rewind_flow({
			chat: chat(),
			services: services(),
			feedback: this.feedback,
			turn_index,
			action,
			alive: () => !input().isDestroyed,
			restore: (draft, images) => {
				composer().fill(draft, images);
				scroll.bottom();
			},
		});

		if (!input().isDestroyed) input().focus();
	};
}
