/** How fast a reel types and streams. */
export const pace = {
	/** Between two typed characters. */
	key_ms: 45,
	/** Between two streamed steps of a reply. */
	step_ms: 70,
	/** Words a reply grows by per step. */
	words_per_step: 3,
};

/**
 * A reply as it arrives: each step is the text so far, cut after a
 * few words, the last step the whole text. Whitespace is kept, so a
 * directive's lines arrive as written.
 */
export function stream_steps(text: string, words_per_step: number) {
	const words = text.match(/\S+\s*/g) ?? [];
	const lead = text.slice(0, text.length - words.join('').length);
	const steps: string[] = [];
	let so_far = lead;

	words.forEach((word, index) => {
		so_far += word;

		if (
			(index + 1) % words_per_step === 0 ||
			index === words.length - 1
		)
			steps.push(so_far);
	});

	return steps;
}
