import {
	mkdirSync,
	mkdtempSync,
	readFileSync,
	rmSync,
	statSync,
	writeFileSync,
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect, test } from 'vite-plus/test';
import { open_database } from './index.ts';
import {
	absolute_database_path,
	config_file,
	database_location,
	save_database_path,
} from './location.ts';

function folders() {
	const root = mkdtempSync(join(tmpdir(), 'svarness-location-'));

	const env = Object.fromEntries([
		['XDG_STATE_HOME', join(root, 'state')],
		['XDG_CONFIG_HOME', join(root, 'config')],
	]);

	return {
		root,
		env,
		done: () => rmSync(root, { recursive: true, force: true }),
	};
}

test('with nothing set the database is state.db in the state folder', () => {
	const { env, root, done } = folders();

	try {
		expect(database_location(env)).toEqual({
			path: join(root, 'state', 'svarness', 'state.db'),
			source: 'default',
		});
	} finally {
		done();
	}
});

test('a saved path wins over the default and says where it came from', () => {
	const { env, root, done } = folders();

	try {
		save_database_path(join(root, 'elsewhere.db'), env);
		expect(database_location(env)).toEqual({
			path: join(root, 'elsewhere.db'),
			source: 'saved',
		});
	} finally {
		done();
	}
});

test('SVARNESS_DB_PATH wins over a saved path', () => {
	const { env, root, done } = folders();

	try {
		save_database_path(join(root, 'saved.db'), env);
		env.SVARNESS_DB_PATH = join(root, 'env.db');
		expect(database_location(env)).toEqual({
			path: join(root, 'env.db'),
			source: 'environment',
		});
	} finally {
		done();
	}
});

test('clearing the saved path goes back to the default and keeps other keys', () => {
	const { env, root, done } = folders();

	try {
		mkdirSync(join(root, 'config', 'svarness'), { recursive: true });
		writeFileSync(config_file(env), '{"other": 1}');
		save_database_path(join(root, 'saved.db'), env);
		expect(
			JSON.parse(readFileSync(config_file(env), 'utf8')),
		).toEqual({
			other: 1,
			database_path: join(root, 'saved.db'),
		});

		save_database_path(undefined, env);
		expect(
			JSON.parse(readFileSync(config_file(env), 'utf8')),
		).toEqual({ other: 1 });
		expect(database_location(env).source).toBe('default');
	} finally {
		done();
	}
});

test('the config file is private', () => {
	const { env, root, done } = folders();

	try {
		save_database_path(join(root, 'saved.db'), env);
		expect(statSync(config_file(env)).mode & 0o777).toBe(0o600);
	} finally {
		done();
	}
});

test('a config file that is not a JSON object stops the open instead of guessing', () => {
	const { env, done } = folders();

	try {
		mkdirSync(join(env.XDG_CONFIG_HOME, 'svarness'), {
			recursive: true,
		});
		writeFileSync(config_file(env), 'not json');
		expect(() => database_location(env)).toThrow(
			'is not a JSON object',
		);
		writeFileSync(config_file(env), '{"database_path": 3}');
		expect(() => database_location(env)).toThrow(
			'non-empty database_path',
		);
	} finally {
		done();
	}
});

test('a typed path is absolute, with ~/ for the home folder', () => {
	expect(absolute_database_path(' ~/db/state.db ')).toBe(
		join(homedir(), 'db', 'state.db'),
	);
	expect(() => absolute_database_path('state.db')).toThrow(
		'absolute path',
	);
});

test('open_database with no path opens the saved one and creates nothing at the default', () => {
	const { env, root, done } = folders();
	const previous = { ...process.env };
	Object.assign(process.env, env);
	delete process.env.SVARNESS_DB_PATH;

	try {
		save_database_path(join(root, 'saved', 'mine.db'), env);
		using db = open_database();
		expect(db.filename).toBe(join(root, 'saved', 'mine.db'));
		expect(() =>
			statSync(join(root, 'state', 'svarness', 'state.db')),
		).toThrow();
	} finally {
		for (const key of [
			'XDG_STATE_HOME',
			'XDG_CONFIG_HOME',
			'SVARNESS_DB_PATH',
		])
			if (previous[key] === undefined) delete process.env[key];
			else process.env[key] = previous[key];
		done();
	}
});
