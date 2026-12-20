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
