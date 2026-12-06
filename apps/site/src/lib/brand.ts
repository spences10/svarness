/**
 * The project's images, imported from the repository's assets/ folder
 * so there is one copy. Vite gives each a hashed URL in the build.
 */
import apple_touch_icon from '$repo/assets/apple-touch-icon.png';
import favicon from '$repo/assets/favicon.svg';
import icon from '$repo/assets/icon.svg';
import social_preview from '$repo/assets/social-preview.png';

export const brand = {
	apple_touch_icon,
	favicon,
	icon,
	/** 1280 × 640: the share card for every page. */
	social_preview,
	social_size: { width: 1280, height: 640 },
} as const;
