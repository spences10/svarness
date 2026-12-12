import {
	parse_talk_file,
	secure_auth_file,
	type TalkFile,
} from '@svarness/model/auth-file';
import { readFileSync, writeFileSync } from 'node:fs';

export function read_talk_file(path: string): TalkFile {
	secure_auth_file(path);

	return parse_talk_file(readFileSync(path, 'utf8'));
}

export function write_talk_file(path: string, file: TalkFile) {
	secure_auth_file(path);
	writeFileSync(path, JSON.stringify(file, null, '\t') + '\n', {
		mode: 0o600,
	});
}
