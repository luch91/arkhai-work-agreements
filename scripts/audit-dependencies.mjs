import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const run = promisify(execFile);
const root = fileURLToPath(new URL('../', import.meta.url));
const destination = resolve(root, 'artifacts/finalization');
await mkdir(destination, { recursive: true });
const npmCli = process.env.npm_execpath;
if (!npmCli) throw new Error('Run with npm run audit:evidence so the selected npm CLI is used.');
for (const [name, directory] of [['root', '.'], ['studio', 'compat/studio-next'], ['frontend', 'compat/studio-next/frontend']]) {
  let stdout;
  let failed = false;
  try { ({ stdout } = await run(process.execPath, [npmCli, 'audit', '--json'], { cwd: resolve(root, directory), timeout: 90_000 })); }
  catch (error) { stdout = error.stdout; failed = true; }
  const report = JSON.parse(stdout);
  await writeFile(resolve(destination, `audit-${name}.json`), JSON.stringify(report, null, 2) + '\n');
  console.log(`${name}: ${report.metadata.vulnerabilities.total} vulnerabilities`);
  if (failed || report.metadata.vulnerabilities.total) process.exitCode = 1;
}
