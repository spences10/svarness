import type { ThemeColors } from '@svarness/presentation';

// OpenTUI paints a scroll box's bar in its own greys. These keep it in the
// theme: the track is the colour the box already paints, so only the thumb
// shows.
//
// The app's boxes pass them as `scrollbarOptions`; the log's box is set by
// `ScrollWatch.attach`, which already holds it.
export function scroll_options(
	theme: Pick<ThemeColors, 'muted' | 'surface'>,
	track: string = theme.surface,
) {
	return {
		trackOptions: {
			foregroundColor: theme.muted,
			backgroundColor: track,
		},
	};
}
