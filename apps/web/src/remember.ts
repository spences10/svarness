// A value kept per key, built on first use; the oldest entry goes once the map
// holds more than `limit`.
export function remember<V>(
	cache: Map<string, V>,
	key: string,
	make: () => V,
	limit = 64,
): V {
	const hit = cache.get(key);

	if (hit !== undefined) return hit;
	const value = make();

	if (cache.size > limit) cache.delete(cache.keys().next().value!);
	cache.set(key, value);

	return value;
}
