import {
	chmodSync,
	mkdirSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { homedir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';
import * as v from 'valibot';

type Environment = Record<string, string | undefined>;

// Where svarness keeps its files: ${XDG_STATE_HOME:-~/.local/state}/svarness.
export const state_dir = (env: Environment = process.env) =>
	join(
		env.XDG_STATE_HOME || join(homedir(), '.local', 'state'),
		'svarness',
	);

// $XDG_CONFIG_HOME/svarness/config.json, beside auth.json. Settings live in
// the database, so the one setting that says where the database is has to
// live outside it.
export const config_file = (env: Environment = process.env) =>
	join(
		env.XDG_CONFIG_HOME || join(homedir(), '.config'),
		'svarness',
		'config.json',
	);

export type DatabaseSource = 'environment' | 'saved' | 'default';

export type DatabaseLocation = {
	path: string;
	source: DatabaseSource;
};

// config.json holds svarness's settings that cannot live in the database.
// Other keys are kept as they are.
const config_schema = v.looseObject({
	database_path: v.optional(v.pipe(v.string(), v.minLength(1))),
});

type Config = v.InferOutput<typeof config_schema>;

function read_config(env: Environment): Config {
	const file = config_file(env);
	let text: string;

	try {
		text = readFileSync(file, 'utf8');
	} catch (error) {
		if (
			error instanceof Error &&
			'code' in error &&
			error.code === 'ENOENT'
		)
			return {};
		throw error;
	}

	try {
		return v.parse(config_schema, JSON.parse(text));
	} catch {
		throw new Error(
			`${file} is not a JSON object with a non-empty database_path string. Fix it or delete it; svarness will not guess where the database is.`,
		);
	}
}

// The database path saved in config.json, if there is one.
export const saved_database_path = (env: Environment = process.env) =>
	read_config(env).database_path;

// The database file in use, and where that came from: SVARNESS_DB_PATH, then
// the path saved in config.json, then state.db in the state folder.
export function database_location(
	env: Environment = process.env,
): DatabaseLocation {
	if (env.SVARNESS_DB_PATH)
		return { path: env.SVARNESS_DB_PATH, source: 'environment' };

	const saved = saved_database_path(env);

	if (saved) return { path: saved, source: 'saved' };

	return {
		path: join(state_dir(env), 'state.db'),
		source: 'default',
	};
}

// The absolute path a typed one means; ~/ is the home folder. Throws for a
// relative path, which would depend on where svarness was started.
export function absolute_database_path(text: string) {
	const path = text.trim().replace(/^~(?=\/|$)/, homedir());

	if (!isAbsolute(path))
		throw new Error(
			'Use an absolute path, or one starting with ~/ for your home folder.',
		);

	return path;
}

// Saves the database path, or clears it for undefined. The other keys of
// config.json stay. The file is private, as auth.json is. The database is
// not moved or copied.
export function save_database_path(
	path: string | undefined,
	env: Environment = process.env,
) {
	const config = read_config(env);

	if (path === undefined) delete config.database_path;
	else config.database_path = absolute_database_path(path);

	const file = config_file(env);
	mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
	writeFileSync(file, `${JSON.stringify(config, null, '\t')}\n`, {
		mode: 0o600,
	});
	chmodSync(file, 0o600);
}
