// Shell scripts that read and check files in a sandbox, so a provider
// with nothing but a shell can still give the file tools what they need.
// Paths and limits are arguments, never part of a script, so a file name
// cannot inject commands. Exit codes say what was wrong. Adapted from
// werker's files.ts (MIT).
import { missing_error } from '@svarness/local';
import type { Sandbox, ShellResult } from './types.ts';

/** One shell word. */
export const quote = (value: string) =>
	`'${value.replaceAll("'", `'\\''`)}'`;

/** Runs `script` with its arguments as `$1`, `$2`... */
export const script_command = (
	script: string,
	args: readonly string[],
) => `sh -c ${quote(script)} sh ${args.map(quote).join(' ')}`;

// $1 root, $2 absolute path. Sets p to the real path, inside root.
const real_inside = `r=$1; q=$2
[ -e "$q" ] || exit 3
p=$(readlink -f -- "$q") || exit 3
case "$p" in "$r"|"$r"/*) ;; *) exit 4 ;; esac`;

/** $3 the most bytes. Prints the real path of a file within them. */
export const check_script = `${real_inside}
[ -d "$p" ] && exit 7
[ -f "$p" ] || exit 5
s=$(wc -c < "$p") || exit 3
[ "$s" -le "$3" ] || { echo "$s"; exit 6; }
printf '%s\\n' "$p"`;

/** The same check, then the bytes as base64. */
export const read_script = `${check_script}
base64 < "$p" | tr -d '\\n'`;

/**
 * Prints the real path, then one line per entry of the first 1001: `d`
 * or `f` and the name, or `o` for anything else (symlinks included).
 */
export const list_script = `${real_inside}
[ -d "$p" ] || exit 5
printf '%s\\n' "$p"
cd -- "$p" || exit 3
ls -A1 | head -n 1001 | while IFS= read -r n; do
if [ -L "$n" ]; then echo o
elif [ -d "$n" ]; then printf 'd%s\\n' "$n"
elif [ -f "$n" ]; then printf 'f%s\\n' "$n"
else echo o; fi
done`;

/**
 * The real path a write to `$2` lands on, its missing folders kept as
 * named. Exit 5: it is a folder.
 */
export const resolve_script = `r=$1; t=$2; rest=
while [ ! -e "$t" ] && [ ! -L "$t" ]; do
rest=/$(basename -- "$t")$rest; t=$(dirname -- "$t")
done
p=$(readlink -f -- "$t")$rest || exit 3
case "$p" in "$r"/*) ;; *) exit 4 ;; esac
[ -d "$p" ] && exit 5
printf '%s\\n' "$p"`;

// Sets c to the SHA-256 of file $1, or - when it does not exist.
const current_hash = `if [ -e "$t" ] || [ -L "$t" ]; then
[ -f "$t" ] || exit 9
c=$( (sha256sum 2>/dev/null || shasum -a 256) < "$t" | cut -d' ' -f1)
else c=-; fi`;

/**
 * Compare-and-swap: moves the staged file `$3` onto `$2` only if `$2`'s
 * SHA-256 is still `$4` (- for absent). Exit 9: it changed.
 */
export const swap_script = `r=$1; t=$2; s=$3
d=$(readlink -f -- "$(dirname -- "$t")") || { rm -f -- "$s"; exit 3; }
case "$d" in "$r"|"$r"/*) ;; *) rm -f -- "$s"; exit 4 ;; esac
${current_hash}
[ "$c" = "$4" ] || { rm -f -- "$s"; exit 9; }
if [ "$c" != - ]; then
chmod "$(stat -c %a -- "$t" 2>/dev/null || stat -f %Lp "$t")" "$s"
fi
mv -f -- "$s" "$t"`;

/** Deletes `$2` only if its SHA-256 is still `$3`. Exit 9: it changed. */
export const remove_script = `r=$1; t=$2
d=$(readlink -f -- "$(dirname -- "$t")") || exit 9
case "$d" in "$r"|"$r"/*) ;; *) exit 4 ;; esac
${current_hash}
[ "$c" = "$3" ] && [ "$c" != - ] || exit 9
rm -f -- "$t"`;

export const outside_error = 'Path is outside the sandbox workspace.';

/** A refused script; `exit_code` says which check failed. */
export class ScriptFailure extends Error {
	readonly exit_code: number;

	constructor(message: string, exit_code: number) {
		super(message);
		this.exit_code = exit_code;
	}
}

/** Why a script refused, as the local file tools word it. */
export function script_error(
	result: ShellResult,
	problems: ReadonlyMap<number, string> = new Map(),
) {
	const code = result.exit_code ?? -1;

	const known = new Map([
		[3, missing_error],
		[4, outside_error],
		[5, missing_error],
		[7, 'Expected a file, not a directory.'],
		...problems,
	]);

	return new ScriptFailure(
		known.get(code) ??
			`The sandbox could not run the file command (exit ${code}): ${result.stderr.trim() || result.stdout.trim()}`,
		code,
	);
}

/** Runs a script and returns its output; throws its error. */
export async function run_script(
	sandbox: Pick<Sandbox, 'shell'>,
	script: string,
	args: readonly string[],
	signal?: AbortSignal,
	problems?: ReadonlyMap<number, string>,
) {
	const result = await sandbox.shell(script_command(script, args), {
		signal,
	});

	if (result.exit_code !== 0) throw script_error(result, problems);

	return result.stdout;
}

/**
 * `Sandbox.read_file` over the shell: for a provider with no file API of
 * its own.
 */
export async function shell_read_file(
	sandbox: Pick<Sandbox, 'shell' | 'root'>,
	path: string,
	max_bytes: number,
	signal?: AbortSignal,
) {
	const absolute = path.startsWith('/')
		? path
		: `${sandbox.root}/${path}`;

	const output = await run_script(
		sandbox,
		read_script,
		[sandbox.root, absolute, String(max_bytes)],
		signal,
		new Map([
			[5, 'Expected a regular file, not a symlink or special file.'],
			[6, `Size limit is ${max_bytes} bytes; select a smaller file.`],
		]),
	);

	const split = output.indexOf('\n');

	return {
		path: output.slice(0, split),
		content: new Uint8Array(
			Buffer.from(output.slice(split + 1), 'base64'),
		),
	};
}
