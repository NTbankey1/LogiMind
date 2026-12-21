import { spawn } from 'node:child_process';
import { existsSync, mkdtempSync, rmSync } from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const frontendDir = path.resolve(__dirname, '..');
const repoRoot = path.resolve(frontendDir, '..', '..');

function getFreePort() {
  return new Promise((resolve, reject) => {
    const server = net.createServer();
    server.unref();
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = server.address();
      server.close(() => resolve(port));
    });
  });
}

function resolvePython() {
  if (process.env.PYTHON) return process.env.PYTHON;
  const venvPython = path.join(repoRoot, '.venv', 'bin', 'python');
  return existsSync(venvPython) ? venvPython : 'python3';
}

function startProcess(command, args, options) {
  const child = spawn(command, args, {
    ...options,
    detached: process.platform !== 'win32',
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  const logs = [];
  const capture = (chunk) => {
    logs.push(chunk.toString());
    if (logs.length > 100) logs.shift();
  };
  child.stdout.on('data', capture);
  child.stderr.on('data', capture);
  child.recentLogs = () => logs.join('');
  return child;
}

async function stopProcess(child) {
  if (!child || child.exitCode !== null) return;
  const exited = new Promise((resolve) => child.once('exit', resolve));
  const sendSignal = (signal) => {
    try {
      if (process.platform === 'win32') child.kill(signal);
      else process.kill(-child.pid, signal);
    } catch {
      // Process already exited.
    }
  };
  sendSignal('SIGTERM');
  await Promise.race([
    exited,
    new Promise((resolve) => setTimeout(resolve, 3000)),
  ]);
  if (child.exitCode === null) sendSignal('SIGKILL');
}

async function waitForHttp(url, child, label, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs;
  let lastError;
  while (Date.now() < deadline) {
    if (child && child.exitCode !== null) {
      throw new Error(
        `${label} exited early with code ${child.exitCode}\n${child.recentLogs()}`
      );
    }
    try {
      const response = await fetch(url);
      if (response.ok) return;
      lastError = new Error(`HTTP ${response.status}`);
    } catch (error) {
      lastError = error;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error(
    `${label} did not become ready at ${url}: ${lastError ?? 'timeout'}\n${
      child?.recentLogs() ?? ''
    }`
  );
}

async function main() {
  const backendPort = await getFreePort();
  const frontendPort = await getFreePort();
  const tempDir = mkdtempSync(path.join(os.tmpdir(), 'logimind-e2e-'));
  const dbPath = path.join(tempDir, 'logimind-e2e.sqlite3');
  let backend;
  let frontend;
  let exitCode = 1;

  const cleanup = async () => {
    await stopProcess(frontend);
    await stopProcess(backend);
    rmSync(tempDir, { recursive: true, force: true });
  };

  const handleSignal = (signal) => {
    cleanup().finally(() => process.exit(signal === 'SIGINT' ? 130 : 143));
  };
  process.once('SIGINT', () => handleSignal('SIGINT'));
  process.once('SIGTERM', () => handleSignal('SIGTERM'));

  try {
    const python = resolvePython();
    backend = startProcess(
      python,
      [
        '-m',
        'uvicorn',
        'logimind.backend.main:app',
        '--host',
        '127.0.0.1',
        '--port',
        String(backendPort),
        '--log-level',
        'warning',
      ],
      {
        cwd: repoRoot,
        env: {
          ...process.env,
          LOGIMIND_DB_PATH: dbPath,
          PYTHONPATH: [path.join(repoRoot, 'src'), process.env.PYTHONPATH]
            .filter(Boolean)
            .join(path.delimiter),
        },
      }
    );
    await waitForHttp(
      `http://127.0.0.1:${backendPort}/api/v1/health/ready`,
      backend,
      'Backend'
    );

    const viteCli = path.join(frontendDir, 'node_modules', 'vite', 'bin', 'vite.js');
    frontend = startProcess(
      process.execPath,
      [
        viteCli,
        '--host',
        '127.0.0.1',
        '--port',
        String(frontendPort),
        '--strictPort',
      ],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          LOGIMIND_BACKEND_URL: `http://127.0.0.1:${backendPort}`,
        },
      }
    );
    await waitForHttp(`http://127.0.0.1:${frontendPort}/`, frontend, 'Frontend');

    const playwrightCli = path.join(
      frontendDir,
      'node_modules',
      '@playwright',
      'test',
      'cli.js'
    );
    const runner = spawn(
      process.execPath,
      [playwrightCli, 'test', ...process.argv.slice(2)],
      {
        cwd: frontendDir,
        env: {
          ...process.env,
          E2E_BASE_URL: `http://127.0.0.1:${frontendPort}`,
        },
        stdio: 'inherit',
      }
    );
    exitCode = await new Promise((resolve, reject) => {
      runner.once('error', reject);
      runner.once('exit', (code, signal) =>
        resolve(code ?? (signal ? 1 : 0))
      );
    });
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    exitCode = 1;
  } finally {
    await cleanup();
  }
  process.exit(exitCode);
}

await main();
