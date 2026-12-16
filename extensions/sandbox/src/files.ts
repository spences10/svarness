import { missing_error } from '@svarness/local';
import type { Sandbox, ShellResult } from './types.ts';

export const quote = (value: string) =>
	`'${value.replaceAll("'", `'\\''`)}'`;

export const script_command = (
	script: string,
	args: readonly string[],
) => `sh -c ${quote(script)} sh ${args.map(quote).join(' ')}`;

const guest_regular_file = `[ -d "$p" ] && exit 7
[ -f "$p" ] || exit 5
s=$(wc -c < "$p") || exit 3
[ "$s" -le "$3" ] || { echo "$s"; exit 6; }`;

// Hand-back stays inside the repository, even through a symlink.
export const check_script = `r=$1; q=$2
[ -e "$q" ] || exit 3
p=$(readlink -f -- "$q") || exit 3
case "$p" in "$r"|"$r"/*) ;; *) exit 4 ;; esac
${guest_regular_file}
printf '%s\\n' "$p"`;

export const guest_file_script = `p=$2
[ -e "$p" ] || exit 3
${guest_regular_file}
readlink -f -- "$p" || exit 3`;

export const list_script = `[ -e "$1" ] || exit 3
[ -d "$1" ] || exit 5
cd -- "$1" || exit 3
for n in .[!.]* ..?* *; do
[ -e "$n" ] || [ -L "$n" ] || continue
if [ -d "$n" ]; then printf '%s/\\0' "$n"
else printf '%s\\0' "$n"; fi
done`;

export const resolve_script = `t=$1; rest=
while [ ! -e "$t" ] && [ ! -L "$t" ]; do
rest=/\${t##*/}$rest; t=\${t%/*}; t=\${t:-/}
done
[ -n "$rest" ] || [ ! -d "$t" ] || exit 5
readlink -fn -- "$t" || exit 3
printf %s "$rest"`;

const current_hash = `if [ -e "$t" ] || [ -L "$t" ]; then
[ -f "$t" ] || exit 9
c=$( (sha256sum 2>/dev/null || shasum -a 256) < "$t" | cut -d' ' -f1)
else c=-; fi`;

export const swap_script = `t=$1; s=$2
${current_hash}
[ "$c" = "$3" ] || { rm -f -- "$s"; exit 9; }
if [ "$c" != - ]; then
chmod "$(stat -c %a -- "$t" 2>/dev/null || stat -f %Lp "$t")" "$s"
fi
mv -f -- "$s" "$t"`;

export const remove_script = `t=$1
${current_hash}
[ "$c" = "$2" ] && [ "$c" != - ] || exit 9
rm -f -- "$t"`;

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
		[4, 'Path is outside the sandbox workspace.'],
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
