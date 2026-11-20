import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';

const forbidden = Buffer.from(String.fromCodePoint(0x2014));
const git = (...args) => execFileSync('git', args, { maxBuffer: 16 * 1024 * 1024 });
const paths = new Set(git('ls-files', '--cached', '--others', '--exclude-standard', '-z')
  .toString('utf8').split('\0').filter(Boolean));
const failures = [];

for (const path of paths) {
  let contents;
  try {
    contents = readFileSync(path);
  } catch (error) {
    if (error.code === 'ENOENT') continue;
    throw error;
  }
  if (Buffer.from(path).includes(forbidden) || contents.includes(forbidden)) {
    failures.push(path);
  }
}

const revisions = git('rev-list', '--all').toString('utf8').trim().split('\n').filter(Boolean);
for (const revision of revisions) {
  if (git('show', '--no-patch', '--format=%B', revision).includes(forbidden)) {
    failures.push(`Commit message ${revision}`);
  }
}

if (failures.length) {
  console.error(`Em dash found in:\n${failures.join('\n')}`);
  process.exitCode = 1;
} else {
  console.log('Writing check passed.');
}
