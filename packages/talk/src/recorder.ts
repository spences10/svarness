import { spawn } from 'node:child_process';
import { sample_rate } from './provider.ts';
import which from 'which';

export type Recording = { stop(): void };

export type Recorder = (on: {
	data(pcm: Uint8Array<ArrayBuffer>): void;
	error(message: string): void;
}) => Recording;

const pw_args = [
	'--raw',
	'--latency',
	'20ms',
	'--rate',
	String(sample_rate),
	'--channels',
	'1',
	'--format',
	's16',
	'-',
];

// pw-record's stdout is block-buffered on a pipe, so audio arrives in 4 KiB
// lumps every 128 ms. stdbuf -o0 (coreutils) makes it write every ~10 ms,
// which is what the meter and a streaming service need.
export function pw_command(which: (name: string) => string | null) {
	return which('stdbuf')
		? ['stdbuf', '-o0', 'pw-record', ...pw_args]
		: ['pw-record', ...pw_args];
}

// PipeWire's recorder, writing the common PCM format to stdout. Audio is
// never written to disk.
export const pw_record: Recorder = (on) => {
	if (!which.sync('pw-record', { nothrow: true })) {
		on.error(
			'Talk records with pw-record (PipeWire), which is not installed.',
		);

		return { stop() {} };
	}

	const [command, ...args] = pw_command((name) =>
		which.sync(name, { nothrow: true }),
	);

	const child = spawn(command, args, {
		stdio: ['ignore', 'pipe', 'ignore'],
	});

	let stopped = false;

	child.stdout.on('data', (chunk: Buffer) => {
		if (!stopped) on.data(new Uint8Array(chunk));
	});
	child.once('error', (error) => {
		if (stopped) return;
		stopped = true;
		on.error(`Recording failed · ${error.message}`);
	});

	return {
		stop() {
			if (stopped) return;
			stopped = true;
			child.kill('SIGINT');
		},
	};
};
