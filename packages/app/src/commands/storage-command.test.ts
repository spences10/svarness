import { notice_text, size_text } from '@svarness/presentation';
import { expect, test } from 'vite-plus/test';
import type { StorageServices } from '../storage.ts';
import { command_of } from './commands.ts';
import { completion_at } from './completion.ts';
import { storage_notice } from './storage-command.ts';

const storage: StorageServices = {
	report: () => ({
		location: { path: '/data/state.db', source: 'saved' },
		bytes: 81 * 1024 * 1024,
		history: [{ label: 'Sessions', value: 3 }],
		activity: [{ label: 'Observability events', value: 12_345 }],
	}),
	compact: () => ({
		before: 81 * 1024 * 1024,
		after: 2 * 1024 * 1024,
	}),
};

test('/storage shows the file, its source, size and row counts', () => {
	const text = notice_text(storage_notice({ storage }, ''));
	expect(text).toContain('/data/state.db (saved setting)');
	expect(text).toContain('81.0 MB on disk');
	expect(text).toContain('Sessions · 3');
	expect(text).toContain('Observability events · 12,345');
});

test('/storage compact says how much space it gave back', () => {
	expect(storage_notice({ storage }, 'compact')).toBe(
		'Compacted the database: 81.0 MB to 2.0 MB.',
	);
});

test('/storage compact says another session may be using the database when it fails', () => {
	const busy: StorageServices = {
		...storage,
		compact: () => {
			throw new Error('database is locked');
		},
	};

	expect(() => storage_notice({ storage: busy }, 'compact')).toThrow(
		/Another svarness session may be using it.*database is locked/,
	);
});

test('/storage refuses other arguments and needs the service', () => {
	expect(() => storage_notice({ storage }, 'vacuum')).toThrow(
		'Usage: /storage [compact]',
	);
	expect(() => storage_notice(undefined, '')).toThrow(
		'Storage unavailable',
	);
});

test('Tab after /storage offers compact', () => {
	expect(completion_at('/storage ')?.options[0].id).toBe('compact');
	expect(completion_at('/storage c')?.options[0].id).toBe('compact');
	expect(completion_at('/storage x')).toBeUndefined();
	expect(completion_at('/storage compact')).toBeUndefined();
	expect(command_of('/storage compact')?.id).toBe('storage');
});

test('sizes read in B, KB, MB and GB', () => {
	expect(size_text(0)).toBe('0 B');
	expect(size_text(2048)).toBe('2 KB');
	expect(size_text(1.5 * 1024 ** 2)).toBe('1.5 MB');
	expect(size_text(3 * 1024 ** 3)).toBe('3.0 GB');
});
