import type { ReplyInput } from './contracts';

// The tool round limit of a turn and the pause when it is reached. `show`
// gets the rounds and the answer callback while the turn waits, then no
// arguments once it goes on. A stopped turn answers false.
export function round_limit(
	rounds: number | undefined,
	signal: AbortSignal,
	show: (limit?: number, resume?: (go: boolean) => void) => void,
): Pick<ReplyInput, 'max_rounds' | 'on_round_limit'> {
	if (!rounds) return {};

	return {
		max_rounds: rounds,
		on_round_limit: async () => {
			const go = await new Promise<boolean>((resolve) => {
				show(rounds, resolve);
				signal.addEventListener('abort', () => resolve(false));
			});

			show();

			return go;
		},
	};
}
