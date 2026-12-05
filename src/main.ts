import { render } from 'opentui-svelte';
import App from './App.svelte';

if (process.argv.includes('--replay')) {
	await render(App);
} else {
	const { create_read_session, live_agent } = await import('./pi');
	const live = live_agent(await create_read_session());
	try {
		await render(App, { props: { live } });
	} catch (error) {
		live.dispose();
		throw error;
	}
}
