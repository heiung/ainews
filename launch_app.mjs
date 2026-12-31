import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT) || 3077;
const APP_URL = `http://127.0.0.1:${PORT}`;
const HEALTH_URL = `${APP_URL}/api/version`;

const args = new Set(process.argv.slice(2));
const serverOnly = args.has('--server-only') || args.has('--no-browser');

async function isServerReady(timeoutMs = 700) {
  try {
    const res = await fetch(HEALTH_URL, {
      cache: 'no-store',
      signal: AbortSignal.timeout(timeoutMs),
    });
    return res.ok;
  } catch {
    return false;
  }
}

async function ensureServerRunning() {
  if (await isServerReady()) {
    return true;
  }

  const child = spawn(
    process.execPath,
    ['--watch', path.join(__dirname, 'preview_server.mjs')],
    {
      cwd: __dirname,
      detached: true,
      windowsHide: true,
      stdio: 'ignore',
      env: {
        ...process.env,
        PORT: String(PORT),
        STRICT_PORT: '1',
      },
    }
  );
  child.unref();

  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    if (await isServerReady(500)) {
      return true;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  return false;
}

function findWebAppBrowser() {
  const localAppData = process.env.LOCALAPPDATA || '';
  const candidates = [
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    localAppData
      ? path.join(localAppData, 'Google', 'Chrome', 'Application', 'chrome.exe')
      : null,
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return candidate;
      }
    } catch {
      // continue
    }
  }
  return null;
}

function openWebAppWindow() {
  const browserPath = findWebAppBrowser();
  if (browserPath) {
    const browser = spawn(browserPath, [`--app=${APP_URL}`], {
      detached: true,
      stdio: 'ignore',
    });
    browser.unref();
    return;
  }

  const fallback = spawn('explorer.exe', [APP_URL], {
    detached: true,
    stdio: 'ignore',
  });
  fallback.unref();
}

async function main() {
  const ready = await ensureServerRunning();
  if (!serverOnly && ready) {
    openWebAppWindow();
  }
  if (!ready) {
    process.exitCode = 1;
  }
}

main();
