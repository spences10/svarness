// Whether a message sent during a reply steers. Enter does what the
// "Enter during a reply" setting chose and Ctrl+Enter the other.
export const steers = (ctrl_enter: boolean, enter_queues: boolean) =>
	ctrl_enter === enter_queues;
