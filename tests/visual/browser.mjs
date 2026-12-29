/** What the visual scripts share: the project's Playwright, and this project served on a free port. */
import { chromium } from 'playwright-core';
import { resolve } from 'node:path';
import { createServer } from 'vite';

export { chromium };
export const root = resolve(import.meta.dirname, '../..');

export async function serve() {
  const server = await createServer({ root, logLevel: 'error', server: { port: 0, host: '127.0.0.1', hmr: false, watch: null } });
  await server.listen();
  const { port } = server.httpServer.address();
  return { url: `http://127.0.0.1:${port}/`, close: () => server.close() };
}

export const launch = () => chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--js-flags=--expose-gc', '--enable-precise-memory-info'] });
