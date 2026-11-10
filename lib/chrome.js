'use strict';
/**
 * Chromium 可执行文件发现与启动
 */
const fs = require('fs');
const os = require('os');
const path = require('path');

function exists(p) {
  try { return !!p && fs.statSync(p).isFile(); } catch (_) { return false; }
}

function globDirs(base, prefix, suffix) {
  let out = [];
  try {
    out = fs.readdirSync(base)
      .filter((n) => n.startsWith(prefix))
      .map((n) => path.join(base, n, suffix))
      .filter(exists)
      .sort((a, b) => {
        const ra = Number((a.match(/(\d{3,5})/) || [0, 0])[1]);
        const rb = Number((b.match(/(\d{3,5})/) || [0, 0])[1]);
        return rb - ra;
      });
  } catch (_) { /* ignore */ }
  return out;
}

/** 返回可用的 Chromium/Chrome 可执行文件路径 */
function findChrome(explicit) {
  if (explicit && exists(explicit)) return explicit;
  if (process.env.MD2PDF_CHROME && exists(process.env.MD2PDF_CHROME)) return process.env.MD2PDF_CHROME;
  if (process.env.CHROME_PATH && exists(process.env.CHROME_PATH)) return process.env.CHROME_PATH;

  const home = os.homedir();
  const cache = path.join(home, '.cache', 'ms-playwright');
  const candidates = [
    ...globDirs(cache, 'chromium-', 'chrome-linux64/chrome'),
    ...globDirs(cache, 'chromium_headless_shell-', 'chrome-linux64/headless_shell'),
    '/usr/bin/google-chrome-stable',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/usr/bin/chromium-browser',
    '/opt/google/chrome/chrome',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  ];
  for (const c of candidates) if (exists(c)) return c;

  try {
    const { chromium } = require('playwright-core');
    const p = chromium.executablePath();
    if (exists(p)) return p;
  } catch (_) { /* ignore */ }
  return null;
}

const LAUNCH_ARGS = [
  '--no-sandbox',
  '--disable-setuid-sandbox',
  '--disable-dev-shm-usage',
  '--disable-gpu',
  '--font-render-hinting=none',
  '--force-color-profile=srgb',
  '--allow-file-access-from-files',
];

async function launchBrowser(executablePath) {
  const { chromium } = require('playwright-core');
  const exe = findChrome(executablePath);
  if (!exe) {
    throw new Error('找不到 Chromium/Chrome。请用 --chrome 指定可执行文件，或设置 MD2PDF_CHROME 环境变量。');
  }
  const browser = await chromium.launch({ executablePath: exe, args: LAUNCH_ARGS });
  return { browser, executablePath: exe };
}

module.exports = { findChrome, launchBrowser, LAUNCH_ARGS };
