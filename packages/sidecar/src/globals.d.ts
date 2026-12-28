declare const __PCD_APP_VERSION__: string;
declare const __PCD_CORE_VERSION__: string;
declare const __PCD_CORE_COMMIT__: string;

/** Optional helpers of the vendored core; not installed in the desktop app (the core loads them lazily). */
declare module 'puppeteer-core';
declare module 'sql.js';
