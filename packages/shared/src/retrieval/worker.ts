import { parentPort, workerData } from 'node:worker_threads';
import { rank } from './search.ts';

parentPort!.postMessage(rank(workerData.request, workerData.files, workerData.bridge));
