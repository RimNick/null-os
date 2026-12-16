/// <reference types="vite/client" />
declare const __APP_VERSION__: string;
interface Window { nullDesktop?: { platform: string; toggleFullscreen: () => Promise<void> } }
