// A scripted changelog over the 16 KiB tool-result limit, so reading it
// exercises the context sidecar.
export function make_changelog(versions = 130) {
	const added = [
		'a `{kind}` option on the file picker',
		'keyboard hints in the status bar',
		'a retry button for failed requests',
		'syntax colours for Svelte and TOML blocks',
		'`/history` search across saved sessions',
		'a copy action on code blocks',
		'themes can be switched while a reply streams',
		'a progress bar for long checks',
	];

	const fixed = [
		'the composer lost its draft after a theme change',
		'a long diff line pushed the scrollbar off screen',
		'a failed check kept showing the previous output',
		'the file picker skipped folders with spaces in the name',
		'ask mode applied the edit before the review closed',
		'the usage line showed a stale count after resume',
		'tab completion replaced the wrong command',
		'a chart with one row drew an empty bar',
	];

	const changed = [
		'check output keeps the last 40 lines',
		'settings are saved after every change',
		'the review panel opens on the first changed line',
		'directives render while their body is still streaming',
		'file reads accept larger files',
		'the status bar shows the check command',
	];

	const pick = (list: string[], i: number, k: number) =>
		list[(i * 3 + k * 5) % list.length];

	const out = ['# Changelog', ''];

	for (let i = 0; i < versions; i++) {
		const n = versions - i;
		const day = 1 + ((i * 7) % 28);
		const month = 1 + (Math.floor(i / 4) % 12);
		const year = 2026 - Math.floor(i / 48);
		const date = `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
		out.push(`## 0.${n}.0 (${date})`, '', '### Added', '');

		for (let k = 0; k < 2; k++)
			out.push(
				`- Added ${pick(added, i, k)} (#${1000 + i * 4 + k}).`,
			);
		out.push('', '### Fixed', '');

		for (let k = 0; k < 2; k++)
			out.push(
				`- Fixed ${pick(fixed, i, k)} (#${1000 + i * 4 + k + 2}).`,
			);

		if (n === 57)
			out.push(
				'- Fixed `/rewind` leaving stale widgets running after a branch (#1337).',
			);
		out.push('', '### Changed', '');
		out.push(`- Changed: ${pick(changed, i, 0)} (#${900 + i}).`, '');
	}

	return out.join('\n');
}
