#!/usr/bin/env node
/**
 * 胡语录 · 预览构建结果（生产模式）
 * 先执行 node scripts/build.mjs，再运行 node scripts/serve.mjs。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DIST, readConfig } from './build.mjs';
import { createStaticServer, listenWithFallback } from './lib/http-utils.mjs';

const args = process.argv.slice(2);
const host = '127.0.0.1';

function readPortArg() {
  const eq = args.find((a) => a.startsWith('--port='));
  if (eq) return Number(eq.split('=')[1]);
  const idx = args.indexOf('--port');
  if (idx !== -1 && args[idx + 1]) return Number(args[idx + 1]);
  return Number(process.env.PORT) || 0;
}

async function main() {
  if (!fs.existsSync(path.join(DIST, 'index.html'))) {
    console.log('\n  还没有找到构建结果。请先运行：node scripts/build.mjs\n');
    process.exitCode = 1;
    return;
  }

  const config = readConfig();
  const { server, startHeartbeat, closeClients } = createStaticServer({
    distDir: DIST,
    liveReload: false,
    cacheControl: 'no-cache',
  });

  let port;
  try {
    port = await listenWithFallback(server, readPortArg() || Number(config.port) || 4321, host);
  } catch (err) {
    console.error(`\n  ✗ 无法启动预览：${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  const heartbeat = startHeartbeat();
  console.log('');
  console.log(`  ${config.title || '胡语录'} · 静态预览`);
  console.log(`  ➜  http://${host}:${port}/`);
  console.log('  按 Ctrl+C 停止服务。');
  console.log('');

  const shutdown = () => {
    clearInterval(heartbeat);
    closeClients();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main();
