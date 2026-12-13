import { parentPort, workerData } from 'node:worker_threads';
import { fit_image } from './resize-image.ts';

parentPort?.postMessage({ resized: await fit_image(workerData) });
