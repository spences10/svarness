import { session_tabs } from '@svarness/presentation';

export const session_views = session_tabs.map((id) => ({
	id,
	label: id[0].toUpperCase() + id.slice(1),
}));
