// Fails unless a file contains every `--has` term and none of the
// `--lacks` terms, ignoring case, and is not empty. `--reply` as the
// file means the turn's final reply (SVARNESS_EVAL_REPLY).
// Usage: node file-contents.js <file|--reply> [--has term...] [--lacks term...]
import { readFileSync } from 'node:fs';

const [target, ...rest] = process.argv.slice(2);

const path =
	target === '--reply' ? process.env.SVARNESS_EVAL_REPLY : target;

if (!path) {
	console.error('No file to read.');
	process.exit(1);
}

const contents = readFileSync(path, 'utf8').toLowerCase();
let mode = '--has';
const misses = [];

for (const arg of rest) {
	if (arg === '--has' || arg === '--lacks') mode = arg;
	else if (
		contents.includes(arg.toLowerCase()) !==
		(mode === '--has')
	)
		misses.push(`${mode} ${arg}`);
}

if (!contents.trim()) misses.push('is empty');

if (misses.length) {
	console.error(`${path}: ${misses.join('; ')}`);
	process.exit(1);
}
