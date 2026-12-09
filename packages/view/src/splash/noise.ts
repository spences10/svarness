// Seeded randomness, so every run of the splash (and every test) plays
// the same way.

// A generator of numbers from 0 to 1 (mulberry32).
export function random(seed: number) {
	let state = seed >>> 0;

	return () => {
		state = (state + 0x6d2b79f5) >>> 0;
		let t = state;

		t = Math.imul(t ^ (t >>> 15), t | 1);
		t ^= t + Math.imul(t ^ (t >>> 7), t | 61);

		return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
	};
}

// A fixed value from 0 to 1 for a grid point.
function lattice(x: number, y: number, seed: number) {
	const hash = Math.imul(
		x * 374761393 + y * 668265263 + seed,
		1274126177,
	);

	return ((hash ^ (hash >>> 13)) >>> 0) / 4294967296;
}

const smooth = (t: number) => t * t * (3 - 2 * t);

// Smooth value noise from 0 to 1.
export function noise(x: number, y: number, seed = 1) {
	const x0 = Math.floor(x);
	const y0 = Math.floor(y);
	const sx = smooth(x - x0);
	const sy = smooth(y - y0);

	const top =
		lattice(x0, y0, seed) +
		(lattice(x0 + 1, y0, seed) - lattice(x0, y0, seed)) * sx;

	const bottom =
		lattice(x0, y0 + 1, seed) +
		(lattice(x0 + 1, y0 + 1, seed) - lattice(x0, y0 + 1, seed)) * sx;

	return top + (bottom - top) * sy;
}
