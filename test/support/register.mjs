// Lets `node --test` load the website's plain .js modules from src/: Vite
// replaces `import.meta.env` when it builds, so here it becomes a fixed object.
import { register } from 'node:module';

register('./viteEnvHooks.mjs', import.meta.url);
