import {
	observability_ranges,
	type ObservabilityRange,
	type ObservabilityRangeName,
} from '@svarness/domain';

export const is_observability_range = (
	value: string,
): value is ObservabilityRangeName =>
	observability_ranges.some((range) => range === value);

const range_ms = {
	'24h': 86_400_000,
	'7d': 604_800_000,
	'30d': 2_592_000_000,
};

// The window a range name stands for at `now`.
export function observability_range(
	name: ObservabilityRangeName,
	now: number,
	offset_ms = 0,
): ObservabilityRange {
	return {
		from: name === 'all' ? 0 : now - range_ms[name],
		to: now + 1,
		offset_ms,
	};
}
