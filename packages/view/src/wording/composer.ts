// The composer's top border when the draft is longer than its box: how many
// of its lines are out of view, and which way. Both screens word it.

export const hidden_lines_text = (count: number, above: boolean) =>
	`${above ? '↑' : '↓'} ${count} more ${count === 1 ? 'line' : 'lines'}`;
