import { onTestFinished } from 'vite-plus/test';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export function scratch_dir(prefix: string) {
	const dir = mkdtempDisposableSync(join(tmpdir(), prefix));
	onTestFinished(() => dir.remove());

	return dir.path;
}
