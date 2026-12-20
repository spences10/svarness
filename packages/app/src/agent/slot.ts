import type {
	ConversationScope,
	WorkspaceUserFiles,
} from '@svarness/domain/harness-api';
import { create_workspace_ports } from '@svarness/local';
import { command_options } from '../local-ports.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import { conversation_scope, dispose_scope } from './host.svelte.ts';
import type { ScopeOptions } from './ports.ts';
import { recorded_host } from './recorded-host.ts';
import type { AgentRecording } from './sessions.ts';
import { child_models } from './team-models.ts';

type RecordedScope = {
	scope: ConversationScope;
	saves: ReturnType<typeof recorded_host>['saves'];
};

type ScopeSettings = Parameters<typeof child_models>[1] &
	Pick<Settings, 'hidden_env'>;

/** One extension file owns a distinct scope for each session it visits. */
export class ConversationScopes {
	#bound?: ConversationScope;
	#sessions = new Map<string, RecordedScope>();
	#current?: () => RecordedScope | undefined;

	get scope() {
		return this.#current?.()?.scope ?? this.#bound;
	}

	get saves() {
		const selected = this.#current?.();

		if (!selected) return;

		return {
			...selected.saves,
			saved_status: (id: string, name: string) => {
				for (const { saves } of this.#sessions.values()) {
					const status = saves.saved_status(id, name);

					if (status) return status;
				}
			},
		};
	}

	start(
		record: AgentRecording,
		session: {
			open: Parameters<typeof child_models>[0];
			settings: ScopeSettings;
			access: Parameters<typeof child_models>[2];
			parent: ScopeOptions['parent'];
			coordinator: ScopeOptions['coordinator'];
			workspace_files?: WorkspaceUserFiles;
			excluded?: readonly string[];
		},
	) {
		void this.dispose();
		const { open, settings, access } = session;
		const models = child_models(open, settings, access);
		const cwd = record.workspace;

		this.#current = () => {
			const id = record.session();

			if (!id) return;
			const prior = this.#sessions.get(id);

			if (prior) return prior;

			const { saves, options } = recorded_host(
				{ ...record, session: () => id },
				(name) => scope.children.find((child) => child.name === name),
				models,
			);

			const scope: ConversationScope = conversation_scope({
				cwd,
				parent: session.parent,
				coordinator: session.coordinator,
				workspace_files: session.workspace_files,
				excluded: session.excluded,
				current: () => record.session() === id,
				...options,
				checkout: (root) =>
					create_workspace_ports(root, command_options(settings)),
			});

			const selected = { scope, saves };
			this.#sessions.set(id, selected);

			return selected;
		};
	}

	bind(options: ScopeOptions) {
		void this.dispose();
		this.#bound = conversation_scope(options);
	}

	async dispose() {
		this.#current = undefined;

		const closing = Array.from(this.#sessions.values(), ({ scope }) =>
			dispose_scope(scope),
		);

		if (this.#bound) closing.push(dispose_scope(this.#bound));
		this.#bound = undefined;
		this.#sessions.clear();
		await Promise.all(closing);
	}
}
