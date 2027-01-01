import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';

const extraArgs = process.argv.slice(2);
const externalBaseUrl = process.env.BASE_URL;

const E2E_PORT = Number(process.env.E2E_PORT ?? 3100);
const BASE_URL = externalBaseUrl ?? `http://127.0.0.1:${E2E_PORT}`;
const TMP_DIR = path.resolve(process.cwd(), '.e2e-tmp');
const SRC_DB = path.resolve(process.cwd(), 'data', 'kathaakaar.sqlite');
const TEST_DB = path.resolve(TMP_DIR, 'kathaakaar.sqlite');

const TSX_CLI = path.resolve(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
const PW_CLI = path.resolve(process.cwd(), 'node_modules', '@playwright', 'test', 'cli.js');
const IS_WIN = process.platform === 'win32';

function cleanupTmp() {
  try {
    fs.rmSync(TMP_DIR, { recursive: true, force: true });
  } catch {
    // ignore cleanup failures
  }
}

async function waitForHealth(url, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = '';
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
      lastErr = `HTTP ${res.status}`;
    } catch (err) {
      lastErr = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Timed out waiting for server at ${url}/api/health (${lastErr})`);
}

function runPlaywright(args, env) {
  return new Promise((resolve) => {
    // Invoking Node directly avoids Windows EINVAL errors when spawning .cmd shims
    // and safely handles spaces in project paths (e.g. "E:\AI Projects\...").
    const child = fs.existsSync(PW_CLI)
      ? spawn(process.execPath, [PW_CLI, 'test', ...args], {
          stdio: 'inherit',
          env,
        })
      : spawn(IS_WIN ? 'npx.cmd' : 'npx', ['playwright', 'test', ...args], {
          stdio: 'inherit',
          shell: IS_WIN,
          env,
        });
    child.on('exit', (code) => resolve(code ?? 1));
    child.on('error', (err) => {
      console.error('Failed to launch Playwright:', err.message);
      resolve(1);
    });
  });
}

async function main() {
  if (externalBaseUrl) {
    console.log(`Running Playwright tests against existing server: ${externalBaseUrl}`);
    const code = await runPlaywright(extraArgs, {
      ...process.env,
      BASE_URL: externalBaseUrl,
    });
    process.exit(code);
  }

  cleanupTmp();
  fs.mkdirSync(TMP_DIR, { recursive: true });

  // Create a consistent SQLite snapshot using VACUUM INTO so WAL writes from a
  // running dev server on port 3000 are captured safely without touching live data.
  if (fs.existsSync(SRC_DB)) {
    const src = new DatabaseSync(SRC_DB, { readOnly: true });
    try {
      const escaped = TEST_DB.replace(/'/g, "''");
      src.exec(`VACUUM INTO '${escaped}';`);
    } finally {
      src.close();
    }
    console.log(`Snapshot copied to ${TEST_DB}`);
  }

  const server = fs.existsSync(TSX_CLI)
    ? spawn(process.execPath, [TSX_CLI, 'server.ts'], {
        detached: !IS_WIN,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PORT: String(E2E_PORT),
          DISABLE_HMR: 'true',
          KATHAAKAAR_DB_PATH: TEST_DB,
        },
      })
    : spawn(IS_WIN ? 'npx.cmd' : 'npx', ['tsx', 'server.ts'], {
        detached: !IS_WIN,
        shell: IS_WIN,
        stdio: ['ignore', 'pipe', 'pipe'],
        env: {
          ...process.env,
          PORT: String(E2E_PORT),
          DISABLE_HMR: 'true',
          KATHAAKAAR_DB_PATH: TEST_DB,
        },
      });

  let serverOutput = '';
  server.stdout.on('data', (chunk) => {
    serverOutput += chunk.toString();
  });
  server.stderr.on('data', (chunk) => {
    serverOutput += chunk.toString();
  });

  const stopServer = () => {
    if (!server.pid) return;
    try {
      if (IS_WIN) {
        spawnSync('taskkill', ['/pid', String(server.pid), '/T', '/F'], { stdio: 'ignore' });
      } else {
        process.kill(-server.pid, 'SIGTERM');
      }
    } catch {
      // already exited
    }
  };
  process.on('SIGINT', () => {
    stopServer();
    cleanupTmp();
    process.exit(130);
  });
  process.on('SIGTERM', () => {
    stopServer();
    cleanupTmp();
    process.exit(143);
  });

  let exitCode = 1;
  try {
    await waitForHealth(BASE_URL, 35_000);
    console.log(`Isolated E2E server ready at ${BASE_URL}`);
    exitCode = await runPlaywright(extraArgs, {
      ...process.env,
      BASE_URL,
    });
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    if (serverOutput.trim()) {
      console.error('Server output:\n' + serverOutput.trim());
    }
  } finally {
    stopServer();
    await new Promise((r) => setTimeout(r, 400));
    cleanupTmp();
  }

  process.exit(exitCode);
}

void main();
