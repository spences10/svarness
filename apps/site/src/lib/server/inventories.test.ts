import { expect, it } from 'vite-plus/test';
import { inventories } from './inventories.ts';
import { inventory_summary } from './inventory-report.ts';

it('retains the tagged CLI and scoped extension downloads with their review notes', () => {
	const cli = inventories.get('svarness-0.21.0-linux-x64.cdx.json');

	const mcp = inventories.get(
		'@svarness-mcp-0.1.3-linux-x64.cdx.json',
	);

	expect(cli?.summary).toMatchObject({
		name: 'svarness',
		version: '0.21.0',
		platform: 'linux-x64',
		revision: '6c945480654b091938c7a39873dde673f2d17c47',
		integrity:
			'sha512-4SoS+U/+KfV5zHXGwyncDHXka6rKP7WEP9VN93gZNwJymHB/KakYEFZtrgXsqBUIpeEW4ilhRsIRuh/GV7Q0RQ==',
	});
	expect(mcp?.summary.name).toBe('@svarness/mcp');
	expect(mcp?.summary.review).toContainEqual(
		expect.stringContaining('No top-level notice or licence file'),
	);
});

it('rejects disagreement between the SHA-512 hash and npm integrity', () => {
	const { text, summary } = inventories.values().next().value!;
	expect(() =>
		inventory_summary(
			text.replace(summary.integrity, 'sha512-incorrect'),
		),
	).toThrow();
});
