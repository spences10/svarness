import { missing_error } from '@svarness/local';
import type { Sandbox, ShellResult } from './types.ts';

export const quote = (value: string) =>
	`'${value.replaceAll("'", `'\\''`)}'`;

export const script_command = (
	script: string,
	args: readonly string[],
) => `sh -c ${quote(script)} sh ${args.map(quote).join(' ')}`;

const real_inside = `r=$1; q=$2
[ -e "$q" ] || exit 3
p=$(readlink -f -- "$q") || exit 3
case "$p" in "$r"|"$r"/*) ;; *) exit 4 ;; esac`;

export const check_script = `${real_inside}
[ -d "$p" ] && exit 7
[ -f "$p" ] || exit 5
s=$(wc -c < "$p") || exit 3
[ "$s" -le "$3" ] || { echo "$s"; exit 6; }
printf '%s\\n' "$p"`;

export const read_script = `${check_script}
base64 < "$p" | tr -d '\\n'`;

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

export const resolve_script = `r=$1; t=$2; rest=
while [ ! -e "$t" ] && [ ! -L "$t" ]; do
rest=/$(basename -- "$t")$rest; t=$(dirname -- "$t")
done
p=$(readlink -f -- "$t")$rest || exit 3
case "$p" in "$r"/*) ;; *) exit 4 ;; esac
[ -d "$p" ] && exit 5
printf '%s\\n' "$p"`;

const current_hash = `if [ -e "$t" ] || [ -L "$t" ]; then
[ -f "$t" ] || exit 9
c=$( (sha256sum 2>/dev/null || shasum -a 256) < "$t" | cut -d' ' -f1)
else c=-; fi`;

export const swap_script = `r=$1; t=$2; s=$3
d=$(readlink -f -- "$(dirname -- "$t")") || { rm -f -- "$s"; exit 3; }
case "$d" in "$r"|"$r"/*) ;; *) rm -f -- "$s"; exit 4 ;; esac
${current_hash}
[ "$c" = "$4" ] || { rm -f -- "$s"; exit 9; }
if [ "$c" != - ]; then
chmod "$(stat -c %a -- "$t" 2>/dev/null || stat -f %Lp "$t")" "$s"
fi
mv -f -- "$s" "$t"`;

export const remove_script = `r=$1; t=$2
d=$(readlink -f -- "$(dirname -- "$t")") || exit 9
case "$d" in "$r"|"$r"/*) ;; *) exit 4 ;; esac
${current_hash}
[ "$c" = "$3" ] && [ "$c" != - ] || exit 9
rm -f -- "$t"`;

export const outside_error = 'Path is outside the sandbox workspace.';

export class ScriptFailure extends Error {
	readonly exit_code: number;

	constructor(message: string, exit_code: number) {
		super(message);
		this.exit_code = exit_code;
	}
}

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
