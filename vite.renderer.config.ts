import type { ConfigEnv, UserConfig } from 'vite';
import { defineConfig } from 'vite';
import path from 'node:path';
import tailwindcss from '@tailwindcss/vite';
import { pluginExposeRenderer } from './vite.base.config';
import pkg from './package.json';

// https://vitejs.dev/config
export default defineConfig((env) => {
  const forgeEnv = env as ConfigEnv<'renderer'>;
  const { root, mode, forgeConfigSelf } = forgeEnv;
  const name = forgeConfigSelf.name ?? '';

  return {
    root,
    mode,
    base: './',
    build: {
      outDir: `.vite/renderer/${name}`,
    },
    plugins: [pluginExposeRenderer(name), tailwindcss()],
    resolve: {
      preserveSymlinks: true,
      alias: { '@': path.resolve(__dirname, 'src') },
    },
    define: {
      __APP_VERSION__: JSON.stringify(pkg.version),
    },
    clearScreen: false,
  } as UserConfig;
});
