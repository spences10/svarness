import assert from 'node:assert/strict';
import { join } from 'node:path';

const module = await import(join(process.cwd(), 'words.js'));

const functions = Object.values(module);

const returns = (input, expected) =>
	functions.some((fn) => {
		try {
			return fn(input) === expected;
		} catch {
			return false;
		}
	});

assert.ok(returns('one two  three', 3), 'a function counts words');

assert.ok(
	returns('hello big world', 'Hello Big World'),
	'a function title-cases',
);
