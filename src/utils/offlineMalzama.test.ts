import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  MALZAMA_DIAGRAM_FILES,
  clearVerifiedOfflineGrant,
  computeDownloadPercent,
  getMalzamaOfflineUrls,
  hasVerifiedOfflineGrant,
  saveVerifiedOfflineGrant,
} from './offlineMalzama.ts';

function createMockStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

test('getMalzamaOfflineUrls returns cover, all 145 WebP pages, and all existing diagram files', () => {
  const urls = getMalzamaOfflineUrls();
  assert.equal(urls[0], '/cover.webp');
  assert.equal(urls.length, 1 + 145 + MALZAMA_DIAGRAM_FILES.length);
  assert.equal(urls.includes('/malzama-pages/page-2.webp'), true);
  assert.equal(urls.includes('/malzama-pages/page-146.webp'), true);

  for (const url of urls) {
    const diskPath = path.resolve(process.cwd(), 'public', url.replace(/^\//, ''));
    assert.ok(fs.existsSync(diskPath), `Offline asset missing on disk: ${diskPath}`);
  }
});

test('computeDownloadPercent clamps cleanly between 0 and 100', () => {
  assert.equal(computeDownloadPercent(0, 0), 0);
  assert.equal(computeDownloadPercent(0, 100), 0);
  assert.equal(computeDownloadPercent(50, 100), 50);
  assert.equal(computeDownloadPercent(176, 176), 100);
  assert.equal(computeDownloadPercent(200, 100), 100);
  assert.equal(computeDownloadPercent(-5, 100), 0);
});

test('verified offline grant binds strictly to matching uid and deviceId and clears cleanly', () => {
  const store = createMockStorage();
  assert.equal(hasVerifiedOfflineGrant('uid-1', 'dev_abc12345', store), false);

  saveVerifiedOfflineGrant('uid-1', 'dev_abc12345', store);
  assert.equal(hasVerifiedOfflineGrant('uid-1', 'dev_abc12345', store), true);
  assert.equal(hasVerifiedOfflineGrant('uid-2', 'dev_abc12345', store), false);
  assert.equal(hasVerifiedOfflineGrant('uid-1', 'dev_other999', store), false);

  clearVerifiedOfflineGrant(store);
  assert.equal(hasVerifiedOfflineGrant('uid-1', 'dev_abc12345', store), false);
});
