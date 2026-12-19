import { AuthFileError } from '@svarness/model/auth-file';
import { lstatSync } from 'node:fs';
import { dirname } from 'node:path';

export function secrets_exist(path: string) {
	const dir = lstatSync(dirname(path), { throwIfNoEntry: false });
	const uid = process.getuid?.();

	if (!dir) return false;

	if (!dir.isDirectory() || (uid !== undefined && dir.uid !== uid))
		throw new AuthFileError('Unsafe extension secrets directory.');
	const file = lstatSync(path, { throwIfNoEntry: false });

	if (!file) return false;

	if (
		!file.isFile() ||
		file.nlink !== 1 ||
		(uid !== undefined && file.uid !== uid)
	)
		throw new AuthFileError('Unsafe extension secrets file.');

	return true;
}
