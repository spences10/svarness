import { expect, test } from 'vite-plus/test';
import { pw_command } from './recorder.ts';

test('pw-record runs unbuffered through stdbuf when it is there', () => {
	expect(pw_command(() => '/usr/bin/stdbuf').slice(0, 3)).toEqual([
		'stdbuf',
		'-o0',
		'pw-record',
	]);
	expect(pw_command(() => null)[0]).toBe('pw-record');
});
