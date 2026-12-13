import { site_themes } from '#lib/server/themes.ts';
import type { LayoutServerLoad } from './$types';

export const load: LayoutServerLoad = () => ({ themes: site_themes });
