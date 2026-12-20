/**
 * 胡语录 · 极简静态文件服务（本地预览用，零依赖）
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';

export const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.htm': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.ico': 'image/x-icon',
  '.avif': 'image/avif',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.xml': 'application/xml; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

function resolveFile(distDir, pathname) {
  let rel;
  try {
    rel = decodeURIComponent(pathname);
  } catch {
    return null;
  }
  if (rel.includes('\0')) return null;

  const candidates = [];
  if (rel.endsWith('/')) candidates.push(rel + 'index.html');
  else {
    candidates.push(rel);
    if (!path.extname(rel)) {
      candidates.push(rel + '.html');
      candidates.push(rel + '/index.html');
    }
  }

  for (const candidate of candidates) {
    const full = path.resolve(distDir, '.' + (candidate.startsWith('/') ? candidate : '/' + candidate));
    if (full !== distDir && !full.startsWith(distDir + path.sep)) continue;
    try {
      if (fs.statSync(full).isFile()) return full;
    } catch {
      /* 试下一个候选 */
    }
  }
  return null;
}

/**
 * @param {{distDir: string, liveReload?: boolean, cacheControl?: string}} options
 */
export function createStaticServer(options) {
  const { distDir, liveReload = false, cacheControl = 'no-store' } = options;
  const clients = new Set();

  const server = http.createServer((req, res) => {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8', Allow: 'GET, HEAD' });
      res.end('Method Not Allowed');
      return;
    }

    let pathname;
    try {
      pathname = new URL(req.url, 'http://localhost').pathname;
    } catch {
      res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Bad Request');
      return;
    }

    // 开发模式下的自动刷新通道（Server-Sent Events）
    if (liveReload && pathname === '/__dev/events') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.write('retry: 800\n\n');
      clients.add(res);
      req.on('close', () => clients.delete(res));
      return;
    }

    const file = resolveFile(distDir, pathname);
    if (!file) {
      const notFound = path.join(distDir, '404.html');
      if (fs.existsSync(notFound)) {
        try {
          const body = fs.readFileSync(notFound);
          res.writeHead(404, {
            'Content-Type': MIME_TYPES['.html'],
            'Content-Length': body.length,
            'Cache-Control': cacheControl,
          });
          res.end(req.method === 'HEAD' ? undefined : body);
        } catch {
          res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
          res.end('Internal Server Error');
        }
      } else {
        res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
        res.end('404 Not Found');
      }
      return;
    }

    let stat;
    try {
      stat = fs.statSync(file);
    } catch {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Internal Server Error');
      return;
    }

    const ext = path.extname(file).toLowerCase();
    const headers = {
      'Content-Type': MIME_TYPES[ext] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': ext === '.html' ? 'no-store' : cacheControl,
      'X-Content-Type-Options': 'nosniff',
    };

    if (req.method === 'HEAD') {
      res.writeHead(200, headers);
      res.end();
      return;
    }

    res.writeHead(200, headers);
    const stream = fs.createReadStream(file);
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
  });

  /** 向所有已连接的浏览器广播事件 */
  function broadcast(event, data) {
    const payload = `event: ${event}\ndata: ${JSON.stringify(data ?? {})}\n\n`;
    for (const client of Array.from(clients)) {
      try {
        client.write(payload);
      } catch {
        clients.delete(client);
      }
    }
  }

  /** SSE 心跳，防止代理或浏览器断开空闲连接 */
  function startHeartbeat(intervalMs = 25000) {
    const timer = setInterval(() => {
      for (const client of Array.from(clients)) {
        try {
          client.write(': ping\n\n');
        } catch {
          clients.delete(client);
        }
      }
    }, intervalMs);
    timer.unref();
    return timer;
  }

  function closeClients() {
    for (const client of Array.from(clients)) {
      try {
        client.end();
      } catch {
        /* ignore */
      }
    }
    clients.clear();
  }

  return { server, clients, broadcast, startHeartbeat, closeClients };
}

/**
 * 尝试监听端口；被占用时自动顺延，返回实际使用的端口号。
 */
export function listenWithFallback(server, preferredPort, host, maxTries = 20) {
  return new Promise((resolve, reject) => {
    let port = Number(preferredPort) || 4321;
    let tries = 0;

    const attempt = () => {
      const onError = (error) => {
        server.removeListener('listening', onListening);
        if (error && error.code === 'EADDRINUSE' && tries < maxTries) {
          tries += 1;
          console.log(`  端口 ${port} 已被占用，换到 ${port + 1} 再试试…`);
          port += 1;
          setTimeout(attempt, 60);
        } else {
          reject(error);
        }
      };
      const onListening = () => {
        server.removeListener('error', onError);
        resolve(port);
      };
      server.once('error', onError);
      server.once('listening', onListening);
      server.listen(port, host);
    };

    attempt();
  });
}

export function openBrowser(url) {
  try {
    if (process.platform === 'win32') {
      const child = spawn('cmd', ['/c', 'start', '', url], { detached: true, stdio: 'ignore', windowsHide: true });
      child.unref();
    } else if (process.platform === 'darwin') {
      const child = spawn('open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    } else {
      const child = spawn('xdg-open', [url], { detached: true, stdio: 'ignore' });
      child.unref();
    }
  } catch {
    /* 打不开浏览器不影响服务本身 */
  }
}
