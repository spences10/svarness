import { mkdtempDisposableSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vite-plus/test';

export function image_files() {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'svarness-img-'));
	onTestFinished(() => dir.remove());

	function write(name: string, contents: Buffer | string = png()) {
		const file = join(dir.path, name);
		writeFileSync(file, contents);

		return file;
	}

	return { dir: dir.path, write };
}

// A minimal PNG header followed by filler.
export function png(width = 3, height = 2, extra = 0) {
	const bytes = Buffer.alloc(33 + extra);
	Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(
		bytes,
	);
	bytes.write('IHDR', 12);
	bytes.writeUInt32BE(width, 16);
	bytes.writeUInt32BE(height, 20);

	return bytes;
}
