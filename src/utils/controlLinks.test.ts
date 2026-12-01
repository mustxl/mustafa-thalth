import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CONTROL_SLOTS_COUNT,
  createEmptyControlSlots,
  isSafeImageDataUrl,
  sanitizeControlSlots,
  sanitizeHttpUrl,
} from './controlLinks.ts';

test('sanitizeHttpUrl accepts valid http/https links and domains while rejecting XSS schemes', () => {
  assert.equal(sanitizeHttpUrl(''), '');
  assert.equal(sanitizeHttpUrl('https://t.me/mustafa_chem'), 'https://t.me/mustafa_chem');
  assert.equal(sanitizeHttpUrl('t.me/mustafa_chem'), 'https://t.me/mustafa_chem');
  assert.equal(sanitizeHttpUrl('http://example.com/test'), 'http://example.com/test');

  assert.equal(sanitizeHttpUrl('javascript:alert(1)'), null);
  assert.equal(sanitizeHttpUrl('JaVaScRiPt:alert(document.cookie)'), null);
  assert.equal(sanitizeHttpUrl('data:text/html,<script>alert(1)</script>'), null);
  assert.equal(sanitizeHttpUrl('vbscript:msgbox(1)'), null);
  assert.equal(sanitizeHttpUrl('not a url'), null);
});

test('isSafeImageDataUrl permits safe raster base64 data URLs and rejects SVG or oversized payloads', () => {
  assert.equal(isSafeImageDataUrl(''), true);
  assert.equal(isSafeImageDataUrl('data:image/png;base64,iVBORw0KGgo='), true);
  assert.equal(isSafeImageDataUrl('data:image/webp;base64,UklGRh4='), true);
  assert.equal(isSafeImageDataUrl('data:image/svg+xml;base64,PHN2Zz4='), false);
  assert.equal(isSafeImageDataUrl('https://evil.example/icon.png'), false);
  assert.equal(isSafeImageDataUrl('data:image/png;base64,' + 'A'.repeat(300_000)), false);
});

test('sanitizeControlSlots returns exactly 4 sanitized slots and strips unsafe payloads', () => {
  const result = sanitizeControlSlots([
    { id: 1, url: 'https://youtube.com/@chem', iconDataUrl: 'data:image/png;base64,AAAA' },
    { id: 2, url: 'javascript:alert(1)', iconDataUrl: 'data:image/svg+xml;base64,PHN2Zz4=' },
    { id: 3, url: 't.me/channel', iconDataUrl: '' },
  ]);

  assert.equal(result.length, CONTROL_SLOTS_COUNT);
  assert.equal(result[0].url, 'https://youtube.com/@chem');
  assert.equal(result[0].iconDataUrl, 'data:image/png;base64,AAAA');
  assert.equal(result[1].url, '');
  assert.equal(result[1].iconDataUrl, '');
  assert.equal(result[2].url, 'https://t.me/channel');
  assert.deepEqual(result[3], createEmptyControlSlots()[3]);
});
