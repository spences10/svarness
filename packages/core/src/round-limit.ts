import type { ReplyInput } from './contracts.ts';

// The tool rounds value that means no limit and no pause.
export const unlimited_rounds = Infinity;

// The tool round limit of a turn and the pause when it is reached. `show`
// gets the rounds and the answer callback while the turn waits, then no
// arguments once it goes on. A stopped turn answers false.
export function round_limit(
	rounds: number | undefined,
	signal: AbortSignal,
	show: (limit?: number, resume?: (go: boolean) => void) => void,
): Pick<ReplyInput, 'max_rounds' | 'on_round_limit'> {
	if (!rounds) return {};

	// Off: the model is told the limit explicitly, so it falls back to nothing.
	if (rounds === unlimited_rounds) return { max_rounds: rounds };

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
