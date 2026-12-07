import { spawn } from 'node:child_process';
import { sample_rate } from './provider';

export type Recording = { stop(): void };

export type Recorder = (on: {
	data(pcm: Uint8Array<ArrayBuffer>): void;
	error(message: string): void;
}) => Recording;

// PipeWire's recorder, writing the common PCM format to stdout. Audio is
// never written to disk.
export const pw_record: Recorder = (on) => {
	const child = spawn(
		'pw-record',
		[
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
		],
		{ stdio: ['ignore', 'pipe', 'ignore'] },
	);

	let stopped = false;

	child.stdout.on('data', (chunk: Buffer) => {
		if (!stopped) on.data(new Uint8Array(chunk));
	});
	child.once('error', (error: NodeJS.ErrnoException) => {
		if (stopped) return;
		stopped = true;
		on.error(
			error.code === 'ENOENT'
				? 'Talk records with pw-record (PipeWire), which is not installed.'
				: `Recording failed · ${error.message}`,
		);
	});

	return {
		stop() {
			if (stopped) return;
			stopped = true;
			child.kill('SIGINT');
		},
	};
};
