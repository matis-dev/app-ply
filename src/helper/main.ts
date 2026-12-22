import { runTask } from '../lib/server/tasks';
import { serve } from './serve';

// If Chrome is gone, writing the reply fails, and there is nobody left to tell.
process.stdout.on('error', () => {});
await serve(process.stdin, process.stdout, runTask);
