// The name on the splash's LED board, in a 5 by 7 dot font.

// # is a lit LED.
const glyphs = {
	S: ['.####', '#....', '#....', '.###.', '....#', '....#', '####.'],
	V: ['#...#', '#...#', '#...#', '#...#', '#...#', '.#.#.', '..#..'],
	A: ['.###.', '#...#', '#...#', '#####', '#...#', '#...#', '#...#'],
	R: ['####.', '#...#', '#...#', '####.', '#.#..', '#..#.', '#...#'],
	N: ['#...#', '##..#', '#.#.#', '#..##', '#...#', '#...#', '#...#'],
	E: ['#####', '#....', '#....', '####.', '#....', '#....', '#####'],
} satisfies Record<string, readonly string[]>;

// The letters of the name, each one the font has.
const name = ['S', 'V', 'A', 'R', 'N', 'E', 'S', 'S'] as const;

// The board: the name with one unlit column between letters.
export const splash_board: readonly string[] = glyphs.S.map(
	(_, row) => name.map((letter) => glyphs[letter][row]).join('.'),
);

export const board_columns = splash_board[0].length;
export const board_rows = splash_board.length;

// Every LED on the board, lit or not, by column and row.
export const board_leds = splash_board.flatMap((pattern, row) =>
	pattern.split('').map((pixel, column) => ({
		column,
		row,
		lit: pixel === '#',
	})),
);
