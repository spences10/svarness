import type { ExtensionPrivateFile } from '@svarness/domain/extension-api';
import {
	mkdtempDisposableSync,
	readFileSync,
	writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { onTestFinished } from 'vite-plus/test';
import { sandbox_keys_path } from '../setup/keys.ts';

export function test_key_file(): ExtensionPrivateFile {
	const dir = mkdtempDisposableSync(join(tmpdir(), 'sandbox-keys-'));
	onTestFinished(() => dir.remove());
	const path = sandbox_keys_path(dir.path);

	return {
		path,
		read: () => readFileSync(path, 'utf8'),
		write: (text) => writeFileSync(path, text),
	};
}
