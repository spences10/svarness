import { doc_menu } from '#lib/server/docs.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({ groups: doc_menu });
