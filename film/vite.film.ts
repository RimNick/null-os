import base from '../vite.config'; import { mergeConfig } from 'vite'; export default mergeConfig(base, { root: new URL('..', import.meta.url).pathname, server: { fs: { strict: false } } });
