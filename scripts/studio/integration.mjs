import { createStudioPlugin } from './server.mjs';

/**
 * 仅在 astro dev 时挂载本地写作台中间件，build 阶段完全不生效。
 */
export default function theoremStudio() {
  return {
    name: 'theorem-studio',
    hooks: {
      'astro:config:setup'({ command, updateConfig, logger }) {
        if (command !== 'dev') return;
        updateConfig({
          vite: {
            plugins: [createStudioPlugin()],
          },
        });
        logger.info('Local studio enabled at /_studio/');
      },
    },
  };
}
