/** Entry point: starts the NULL online server with settings from the environment. */
import { startServer } from './index';

startServer().then(({ close }) => {
  const stop = () => { void close().then(() => process.exit(0)); };
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
}).catch((e) => { console.error(e); process.exit(1); });
