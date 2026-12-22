import { outline_headings } from '#lib/server/docs.ts';
import review from '$repo/security/README.md?text';

export const load = () => ({
	headings: outline_headings(review.sections),
});
