import path from 'node:path';
import { existsSync } from 'node:fs';
import { loadConfig } from './config';
import { createApp } from './app';

function main(): void {
  const isProd = process.env.NODE_ENV === 'production';

  // In production `npm start` serves a PREBUILT client. Fail loudly if it is missing
  // rather than starting a server that 404s every page (§5.1).
  if (isProd) {
    const indexHtml = path.resolve(process.cwd(), 'dist/web/index.html');
    if (!existsSync(indexHtml)) {
      console.error('dist/web not found — run `npm run build` first.');
      process.exit(1);
    }
  }

  const cfg = loadConfig();
  const app = createApp({ cfg });

  app.listen(cfg.port, cfg.host, () => {
    console.log(`Learning Tree server on http://${cfg.host}:${cfg.port}`);
    console.log(`Serving content from: ${cfg.contentRoot}`);
  });
}

main();
