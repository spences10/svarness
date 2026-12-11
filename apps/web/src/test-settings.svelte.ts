// Reactive settings for tests, like the terminal's Settings class.
export class TestSettings {
	theme = $state('Midnight');
	check = $state('pnpm test');
	enter_reply = $state('steer');
	splash = $state('on');
	tab_title = $state('on');
	title_spinner = $state('quarters');
	spinner_speed = $state('1000');
	project = 'svarness';
}
