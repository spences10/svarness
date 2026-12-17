import type { HookedCall, ToolHooks } from '@svarness/domain';
import type { ExtensionContext } from '@svarness/domain/extension-api';
import type { FileRegistrations } from './registrations.ts';

const default_reason = 'Blocked by an extension.';

export const blocked_reason = (reason: string, file: string) =>
	`${reason} (blocked by the extension ${file})`;

export type ToolHookContext = (
	signal: AbortSignal,
	source: string,
) => ExtensionContext;

export function extension_tool_hooks(
	files: readonly Pick<
		FileRegistrations,
		'file' | 'calls' | 'results'
	>[],
	ready: () => Promise<void>,
	context: ToolHookContext,
): ToolHooks {
	const tokens = new WeakMap<HookedCall, object>();

	const hook_context = (
		call: HookedCall,
		signal: AbortSignal,
		file: string,
	) => ({
		...context(signal, file),
		call_token: tokens.getOrInsertComputed(call, () =>
			Object.freeze({}),
		),
	});

	return {
		before: async (call, signal) => {
			await ready();

			if (signal.aborted) return undefined;

			for (const { file, calls } of files)
				for (const handler of calls) {
					const ctx = hook_context(call, signal, file);
					const answer = await handler(structuredClone(call), ctx);

					if (answer?.block)
						return blocked_reason(
							answer.reason ?? default_reason,
							file,
						);

					if (ctx.signal.aborted) return undefined;
				}

			return undefined;
		},
		after: async (call, result, signal) => {
			if (signal.aborted) return undefined;
			let text: string | undefined;

			for (const { file, results } of files)
				for (const handler of results) {
					const ctx = hook_context(call, signal, file);

					const answer = await handler(
						{
							...structuredClone(call),
							...result,
							text: text ?? result.text,
						},
						ctx,
					);

					if (ctx.signal.aborted) return undefined;

					if (answer) ({ text } = answer);
				}

			return text;
		},
	};
}
