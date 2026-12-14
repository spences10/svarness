import { expect, test } from 'vite-plus/test';
import { queue_when } from './queue.ts';

test('the queue tells when each message will be delivered', () => {
	expect(queue_when('steer')).toBe('next tool step');
	expect(queue_when('message')).toBe('after the reply');
});
