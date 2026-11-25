import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const workspace = readFileSync(new URL('../app/public/workspace.mjs', import.meta.url), 'utf8');

test('workspace exposes every required persisted lifecycle area', () => {
  for (const label of ['Overview', 'Agreement details', 'Agent activity', 'Evidence submission', 'Dispute centre',
    'Settlement', 'Audit history']) assert.match(workspace, new RegExp(`'${label}'`));
});

test('workspace provides copy and network explorer controls for persisted identifiers', () => {
  assert.match(workspace, /navigator\.clipboard\.writeText/);
  assert.match(workspace, /https:\/\/sepolia\.etherscan\.io\/tx\//);
  assert.match(workspace, /https:\/\/explorer-studio-dev\.genlayer\.com\/tx\//);
  for (const label of ['Escrow UID', 'Fulfilment UID', 'Evidence ID', 'Content hash', 'Counsel transaction',
    'Settlement transaction']) assert.match(workspace, new RegExp(`'${label}'`));
});
