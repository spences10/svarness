#!/usr/bin/env node
// The svarness bin (copied to dist/cli.js by build.ts). Plain JavaScript with
// no imports beyond Node's, so it runs before anything else is checked.
//
// OpenTUI needs `node:ffi`, which Node only offers behind --experimental-ffi
// (and prints an ExperimentalWarning for). Svelte's default entry points are
// its server build; the `svelte-custom-renderer` condition points them at the
// client build that drives a custom renderer (what `opentui-svelte/register`
// does when running from source). So this launcher checks the Node version and
// runs main.js in a child Node process with those flags, unless it was already
// started with them.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const minimum = [26, 4];

const [major = 0, minor = 0] = process.versions.node
	.split('.')
	.map(Number);

if (
	major < minimum[0] ||
	(major === minimum[0] && minor < minimum[1])
) {
	console.error(
		`svarness needs Node ${minimum.join('.')} or later; this is Node ${process.versions.node}.`,
	);
	process.exit(1);
}

const flags = [
	'--experimental-ffi',
	'--disable-warning=ExperimentalWarning',
	'--conditions=svelte-custom-renderer',
];

const main = new URL('./main.js', import.meta.url);

if (flags.every((flag) => process.execArgv.includes(flag))) {
	await import(main.href);
} else {
	const child = spawn(
		process.execPath,
		[...flags, fileURLToPath(main), ...process.argv.slice(2)],
		{ stdio: 'inherit' },
	);

	// Ctrl-C reaches the child too (same foreground group); wait for it.
	process.on('SIGINT', () => {});

	for (const signal of ['SIGTERM', 'SIGHUP'])
		process.on(signal, () => child.kill(signal));

	child.on('exit', (code, signal) => {
		if (signal) process.kill(process.pid, signal);
		else process.exit(code ?? 1);
	});
}
