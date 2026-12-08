import type { RevertSummary } from '@svarness/core';

// "Reverted 2 changes · 1 skipped: greet.ts changed since"
export function revert_text({
	reverted,
	stale,
	failed,
}: RevertSummary) {
	const plural = (n: number) => `${n} change${n === 1 ? '' : 's'}`;

	return [
		reverted || (!stale.length && !failed.length)
			? `Reverted ${plural(reverted)}`
			: 'Nothing reverted',
		stale.length &&
			`${stale.length} skipped: ${[...new Set(stale)].join(', ')} changed since`,
		failed.length &&
			`${failed.length} failed: ${[...new Set(failed)].join(', ')}`,
	]
		.filter(Boolean)
		.join(' · ');
}
