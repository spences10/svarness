import type { ChatModel } from '@svarness/domain';
import type { ModelAccess, Selection } from '@svarness/model';
import type {
	ModelFor,
	ReadTools,
	SandboxPlace,
} from '@svarness/team';
import { thinking_levels } from '../model-catalog.ts';
import type { Settings } from '../settings/settings.svelte.ts';

type Open = (
	selection: () => Selection,
	suggesting: () => boolean,
	tools?: ReadTools,
	// The id the agent's requests are cached under.
	session?: () => string | undefined,
	// Set for a sandbox agent: its context is built for the sandbox.
	place?: SandboxPlace,
) => ChatModel;

const levels: readonly string[] = thinking_levels.map((l) => l.value);

/**
 * Each agent's own model, and what agent_spawn tells the model it may
 * choose: models of the providers the user has signed in to. Unchosen
 * parts inherit the coordinator's selection when the agent starts.
 */
export function team_models(
	open: Open,
	settings: Pick<Settings, 'provider' | 'model' | 'thinking'>,
	access: Pick<ModelAccess, 'configured' | 'model'>,
) {
	let signed_in: readonly string[] = [];

	// Read again each time agent_spawn is offered, for the next turn.
	const refresh = () =>
		void access.configured().then(
			(found) => (signed_in = found.map((f) => f.provider)),
			() => {},
		);

	refresh();

	// `provider/model`, or a model id of the current provider.
	const resolve = (choice: string) => {
		const at = choice.indexOf('/');
		const provider = choice.slice(0, at);

		if (at > 0 && access.model(provider, choice.slice(at + 1)))
			return { provider, model: choice.slice(at + 1) };
		const current = settings.provider || signed_in[0] || '';

		if (access.model(current, choice))
			return { provider: current, model: choice };
		throw new Error(
			`No model ${choice}. Give provider/model, e.g. ${current || 'openai'}/<model>.`,
		);
	};

	const model_for = (
		{ model, thinking, tools, place }: Parameters<ModelFor>[0],
		session?: () => string | undefined,
	) => {
		const chosen = model ? resolve(model) : undefined;

		if (chosen && !signed_in.includes(chosen.provider))
			throw new Error(
				`You are not signed in to ${chosen.provider}. Signed in: ${signed_in.join(', ') || 'none'}.`,
			);

		if (thinking && !levels.includes(thinking))
			throw new Error(
				`No thinking level ${thinking}. Levels: ${levels.join(', ')}.`,
			);

		const selection = {
			provider: chosen?.provider ?? settings.provider,
			model: chosen?.model ?? settings.model,
			thinking: thinking ?? settings.thinking,
		};

		const chat_model = open(
			() => selection,
			// Next-prompt suggestions are for the user, not for agents.
			() => false,
			// Its worktree's or sandbox's, so it reads where it writes.
			tools,
			session,
			place,
		);

		return { model: chat_model, selection };
	};

	const describe = () => {
		refresh();

		return `model: provider/model of a provider the user is signed in to (${signed_in.join(', ') || 'none found yet'}); default ${settings.provider || 'the first signed in'}/${settings.model || 'unset'}. thinking: ${levels.join(', ')}; a model clamps it to a level it accepts. Default: yours.`;
	};

	return { model_for, describe };
}
