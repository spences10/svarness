import { themes } from '@svarness/view';

// Reactive settings for tests, like the terminal's Settings class.
export class TestSettings {
	activity_display = $state('compact');
	reduce_motion = $state('off');
	set(key: 'activity_display' | 'reduce_motion', value: string) {
		this[key] = value;
	}
	active_theme = $state.raw(themes[0]);
	check = $state('pnpm test');
	enter_reply = $state('steer');
	splash = $state('on');
	tab_title = $state('on');
	title_spinner = $state('quarters');
	spinner_speed = $state('1000');
	project = 'svarness';
}
