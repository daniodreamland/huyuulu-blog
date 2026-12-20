#!/usr/bin/env node
/**
 * 胡语录 · 本地预览（开发模式）
 *
 *   node scripts/dev.mjs            启动并监听修改，自动重新生成 + 刷新浏览器
 *   node scripts/dev.mjs --open     同时打开浏览器
 *   node scripts/dev.mjs --port=5000
 *
 * 零依赖：只使用 Node.js 自带模块。
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { build, DIST, ROOT, readConfig } from './build.mjs';
import { createStaticServer, listenWithFallback, openBrowser } from './lib/http-utils.mjs';

const __filename = fileURLToPath(import.meta.url);
const isMain = process.argv[1] && path.resolve(process.argv[1]) === __filename;

const args = process.argv.slice(2);
const host = '127.0.0.1';

function readPortArg() {
  const eq = args.find((a) => a.startsWith('--port='));
  if (eq) return Number(eq.split('=')[1]);
  const idx = args.indexOf('--port');
  if (idx !== -1 && args[idx + 1]) return Number(args[idx + 1]);
  return Number(process.env.PORT) || 0;
}

export async function startDevServer() {
  let config;
  try {
    config = readConfig();
  } catch (err) {
    console.error(`\n✗ ${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  try {
    await build({ dev: true, silent: true });
  } catch (err) {
    console.error(`\n✗ 首次生成失败：\n${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  const { server, clients, broadcast, startHeartbeat, closeClients } = createStaticServer({
    distDir: DIST,
    liveReload: true,
    cacheControl: 'no-store',
  });

  const preferredPort = readPortArg() || Number(config.port) || 4321;
  let port;
  try {
    port = await listenWithFallback(server, preferredPort, host);
  } catch (err) {
    console.error(`\n✗ 无法启动本地预览：${err.message}\n`);
    process.exitCode = 1;
    return;
  }

  const url = `http://${host}:${port}/`;
  const heartbeat = startHeartbeat();

  /* ---------------- 监听内容与资源 ---------------- */

  const watchers = [];
  let timer = null;
  let building = false;
  let pending = false;

  async function rebuild() {
    if (building) {
      pending = true;
      return;
    }
    building = true;
    const started = Date.now();
    try {
      const result = await build({ dev: true, silent: true });
      console.log(`  ↻ 已重新生成（${Date.now() - started} ms）· ${result.posts.length} 篇文章`);
      for (const warning of result.stats.warnings) console.warn(`    提示：${warning}`);
      broadcast('reload', { time: Date.now() });
    } catch (err) {
      console.error(`  ✗ 重新生成失败：\n${String(err.message || err)
        .split('\n')
        .map((line) => '    ' + line)
        .join('\n')}`);
      broadcast('build-error', { message: String(err.message || err) });
    } finally {
      building = false;
      if (pending) {
        pending = false;
        scheduleRebuild();
      }
    }
  }

  function scheduleRebuild() {
    clearTimeout(timer);
    timer = setTimeout(rebuild, 140);
  }

  function watch(target) {
    if (!fs.existsSync(target)) return;
    try {
      const watcher = fs.watch(target, { recursive: true }, () => scheduleRebuild());
      watcher.on('error', () => {
        /* 编辑器偶发的重命名事件可能导致监听报错，忽略即可，下次保存会重新触发 */
      });
      watchers.push(watcher);
    } catch {
      /* 某些环境不支持 recursive 监听时静默降级 */
    }
  }

  watch(path.join(ROOT, 'content'));
  watch(path.join(ROOT, 'src'));
  watch(path.join(ROOT, 'site.config.json'));

  console.log('');
  console.log(`  ${config.title || '胡语录'} · 本地预览已启动`);
  console.log(`  ➜  ${url}`);
  console.log('  正在监听 content/、src/ 与 site.config.json，保存后会自动刷新页面。');
  console.log('  按 Ctrl+C 停止服务。');
  console.log('');

  if (args.includes('--open') || args.includes('-o')) {
    setTimeout(() => openBrowser(url), 150);
  }

  let closing = false;
  function shutdown() {
    if (closing) return;
    closing = true;
    console.log('\n  已停止本地预览，再见。\n');
    clearTimeout(timer);
    clearInterval(heartbeat);
    for (const watcher of watchers) {
      try {
        watcher.close();
      } catch {
        /* ignore */
      }
    }
    closeClients();
    server.close(() => process.exit(0));
    setTimeout(() => process.exit(0), 500).unref();
  }

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
  // 双击 start.cmd 时，关闭命令行窗口也能结束进程
  process.on('SIGHUP', shutdown);
  void clients;
}

if (isMain) {
  startDevServer();
}
