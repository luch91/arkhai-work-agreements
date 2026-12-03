import { build } from 'esbuild';
import { readFile, mkdir, writeFile, rm } from 'node:fs/promises';
import path from 'node:path';
const root = path.resolve(import.meta.dirname, '..');
const outdir = path.join(root, 'app/public/wallet-kit');
const config = JSON.parse(await readFile(path.join(root, 'app/wallet-config.json'), 'utf8'));
config.projectId = process.env.REOWN_PROJECT_ID || config.projectId;
if (config.projectId && !/^[a-f0-9]{32}$/i.test(config.projectId)) throw new Error('REOWN_PROJECT_ID must be a 32-character hexadecimal project ID.');
// Only generated wallet files live in this exact directory.
await rm(outdir, { recursive: true, force: true });
await mkdir(outdir, { recursive: true });
await build({ entryPoints: { reown: path.join(root, 'app/client/reown.mjs') }, outdir,
  bundle: true, format: 'esm', splitting: true, platform: 'browser', target: 'es2022',
  minify: true, define: { 'process.env.NODE_ENV': '"production"' }, legalComments: 'external',
});
await writeFile(path.join(outdir, 'config.json'), JSON.stringify(config));
console.log(`Wallet module built${config.projectId ? ' with Reown configuration' : '; Reown project ID is pending'}.`);
