'use strict';

// Unit tests for the pure, browser-independent helpers in the userscript.
// The script exports them via a Node-only hook, so we can require it directly.
const assert = require('assert');
const {
  qnTier,
  buildResumeUrl,
  qnFromLabel,
  disableAudioOnlyConfig,
} = require('../bili-overdrive-hd.user.js');

let passed = 0;
function check(name, fn) {
  fn();
  passed++;
  console.log('  ok  ' + name);
}

// ---- qnTier: which switching path a target qn needs (ceiling = 80) ----
check('qnTier: 360P/480P switch in place', () => {
  assert.strictEqual(qnTier(16, 80), 'instant');
  assert.strictEqual(qnTier(32, 80), 'instant');
});
check('qnTier: 720P/1080P need a reload', () => {
  assert.strictEqual(qnTier(64, 80), 'reload');
  assert.strictEqual(qnTier(80, 80), 'reload');
});
check('qnTier: above the ceiling is blocked', () => {
  assert.strictEqual(qnTier(112, 80), 'blocked');
  assert.strictEqual(qnTier(120, 80), 'blocked');
});
check('qnTier: string data-value coerces', () => {
  assert.strictEqual(qnTier('64', 80), 'reload');
  assert.strictEqual(qnTier('32', 80), 'instant');
});
check('qnTier: ceiling of 64 makes 80 blocked', () => {
  assert.strictEqual(qnTier(80, 64), 'blocked');
  assert.strictEqual(qnTier(64, 64), 'reload');
});

// ---- buildResumeUrl: pin ?t= while preserving everything else ----
check('buildResumeUrl: adds floored t seconds', () => {
  const u = new URL(buildResumeUrl('https://www.bilibili.com/video/BV1x/', 90.7));
  assert.strictEqual(u.searchParams.get('t'), '90');
  assert.strictEqual(u.pathname, '/video/BV1x/');
});
check('buildResumeUrl: preserves existing params (?p=, tracking)', () => {
  const u = new URL(buildResumeUrl('https://www.bilibili.com/video/BV1x/?p=2&spm_id_from=abc', 120));
  assert.strictEqual(u.searchParams.get('t'), '120');
  assert.strictEqual(u.searchParams.get('p'), '2');
  assert.strictEqual(u.searchParams.get('spm_id_from'), 'abc');
});
check('buildResumeUrl: replaces an existing t', () => {
  const u = new URL(buildResumeUrl('https://www.bilibili.com/video/BV1x/?t=5', 200));
  assert.strictEqual(u.searchParams.get('t'), '200');
  assert.strictEqual(u.searchParams.getAll('t').length, 1);
});
check('buildResumeUrl: clamps/degrades bad input to t=0', () => {
  assert.strictEqual(new URL(buildResumeUrl('https://x/v', -3)).searchParams.get('t'), '0');
  assert.strictEqual(new URL(buildResumeUrl('https://x/v')).searchParams.get('t'), '0');
});

// ---- qnFromLabel: menu text -> qn (fallback path) ----
check('qnFromLabel: maps native labels', () => {
  assert.strictEqual(qnFromLabel('1080P 高码率'), 112);
  assert.strictEqual(qnFromLabel('1080P 高清'), 80);
  assert.strictEqual(qnFromLabel('720P 准高清'), 64);
  assert.strictEqual(qnFromLabel('480P 标清'), 32);
  assert.strictEqual(qnFromLabel('360P 流畅'), 16);
});
check('qnFromLabel: 自动/unknown -> null', () => {
  assert.strictEqual(qnFromLabel('自动'), null);
  assert.strictEqual(qnFromLabel(''), null);
});

// ---- disableAudioOnlyConfig: preserve player KV while disabling video teardown ----
check('disableAudioOnlyConfig: creates the minimal config from empty storage', () => {
  assert.deepStrictEqual(JSON.parse(disableAudioOnlyConfig(null)), {
    dash_config: { audio_only_config: { enabled: false } },
  });
});
check('disableAudioOnlyConfig: preserves unrelated and nested player settings', () => {
  const raw = JSON.stringify({
    untouched: { value: 1 },
    dash_config: {
      abr: { enabled: true },
      audio_only_config: { enabled: true, default_time: 45, custom: 'keep' },
    },
  });
  assert.deepStrictEqual(JSON.parse(disableAudioOnlyConfig(raw)), {
    untouched: { value: 1 },
    dash_config: {
      abr: { enabled: true },
      audio_only_config: { enabled: false, default_time: 45, custom: 'keep' },
    },
  });
});
check('disableAudioOnlyConfig: is idempotent', () => {
  const once = disableAudioOnlyConfig('{}');
  assert.strictEqual(disableAudioOnlyConfig(once), once);
});
check('disableAudioOnlyConfig: refuses malformed or incompatible storage', () => {
  assert.strictEqual(disableAudioOnlyConfig('{broken'), null);
  assert.strictEqual(disableAudioOnlyConfig('[]'), null);
  assert.strictEqual(disableAudioOnlyConfig('{"dash_config":[]}'), null);
  assert.strictEqual(disableAudioOnlyConfig('{"dash_config":{"audio_only_config":[]}}'), null);
});

console.log('\n' + passed + ' checks passed');
