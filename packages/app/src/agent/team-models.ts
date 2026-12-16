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
	session?: () => string | undefined,
	place?: SandboxPlace,
) => ChatModel;

const levels: readonly string[] = thinking_levels.map((l) => l.value);

export function team_models(
	open: Open,
	settings: Pick<Settings, 'provider' | 'model' | 'thinking'>,
	access: Pick<ModelAccess, 'configured' | 'model'>,
) {
	let signed_in: readonly string[] = [];

	const refresh = () =>
		void access.configured().then(
			(found) => (signed_in = found.map((f) => f.provider)),
			() => {},
		);

	refresh();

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
			() => false,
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
