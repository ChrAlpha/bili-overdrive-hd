'use strict';

// Unit tests for the pure, browser-independent helpers in the userscript.
// The script exports them via a Node-only hook, so we can require it directly.
const assert = require('assert');
const {
  qnTier,
  buildResumeUrl,
  qnFromLabel,
  disableAudioOnlyConfig,
  installAudioOnlyReadPolicy,
  isHighPlaybackActive,
  buildDashSwitchPlan,
  dashSwitchErrorStatus,
  pickKeepQn,
  keepRetryDelay,
  exhaustedTrialRecord,
  installStorageReadPolicy,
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
check('qnTier: 720P/1080P use the DASH fast path', () => {
  assert.strictEqual(qnTier(64, 80), 'dash');
  assert.strictEqual(qnTier(80, 80), 'dash');
});
check('qnTier: above the ceiling is blocked', () => {
  assert.strictEqual(qnTier(112, 80), 'blocked');
  assert.strictEqual(qnTier(120, 80), 'blocked');
});
check('qnTier: string data-value coerces', () => {
  assert.strictEqual(qnTier('64', 80), 'dash');
  assert.strictEqual(qnTier('32', 80), 'instant');
});
check('qnTier: ceiling of 64 makes 80 blocked', () => {
  assert.strictEqual(qnTier(80, 64), 'blocked');
  assert.strictEqual(qnTier(64, 64), 'dash');
});

// ---- buildDashSwitchPlan: validate the live manifest before touching core ----
check('buildDashSwitchPlan: plans video and matching audio upgrades', () => {
  const video = [{ id: 16 }, { id: 32 }, { id: 64 }, { id: 80 }];
  const audio = [{ id: 30216 }, { id: 30232 }, { id: 30280 }];
  assert.deepStrictEqual(buildDashSwitchPlan(video, audio, 16, 64), {
    videoQn: 64,
    audioQn: 30232,
  });
  assert.deepStrictEqual(buildDashSwitchPlan(video, audio, 32, 80), {
    videoQn: 80,
    audioQn: 30280,
  });
});
check('buildDashSwitchPlan: tolerates string ids and optional audio tiers', () => {
  const video = [{ id: '16' }, { id: '80' }];
  assert.deepStrictEqual(buildDashSwitchPlan(video, [{ id: '30216' }], 16, '80'), {
    videoQn: 80,
    audioQn: null,
  });
});
check('buildDashSwitchPlan: rejects a stale or incomplete core manifest', () => {
  const video = [{ id: 16 }, { id: 32 }];
  assert.strictEqual(buildDashSwitchPlan(video, [], 16, 80), null);
  assert.strictEqual(buildDashSwitchPlan([{ id: 80 }], [], 16, 80), null);
  assert.strictEqual(buildDashSwitchPlan(null, null, 16, 80), null);
});

// ---- dashSwitchErrorStatus: slow/busy kernel states must not force reload ----
check('dashSwitchErrorStatus: classifies retryable and timeout outcomes', () => {
  assert.strictEqual(dashSwitchErrorStatus(20003, 16, 80), 'busy');
  assert.strictEqual(dashSwitchErrorStatus(20005, 16, 80), 'timeout');
  assert.strictEqual(dashSwitchErrorStatus(20006, 16, 80), 'busy');
  assert.strictEqual(dashSwitchErrorStatus(20008, 16, 80), 'busy');
});
check('dashSwitchErrorStatus: same-value is success only at the target', () => {
  assert.strictEqual(dashSwitchErrorStatus(20004, 80, 80), 'switched');
  assert.strictEqual(dashSwitchErrorStatus('20004', 32, 80), 'busy');
  assert.strictEqual(dashSwitchErrorStatus(20001, 16, 80), 'failed');
});

check('dashSwitchErrorStatus: near the end keeps playing instead of reloading', () => {
  assert.strictEqual(dashSwitchErrorStatus(20009, 16, 80), 'near-end');
});

// ---- pickKeepQn / keepRetryDelay: what the keeper holds, and how hard ----
check('pickKeepQn: best representation not above the wanted qn', () => {
  const video = [{ id: 16 }, { id: '32' }, { id: 64 }, { id: 80 }, { id: 80 }];
  assert.strictEqual(pickKeepQn(video, 80), 80);
  assert.strictEqual(pickKeepQn(video, 32), 32);
  assert.strictEqual(pickKeepQn([{ id: 16 }, { id: 64 }], 80), 64);
  assert.strictEqual(pickKeepQn([{ id: 16 }, { id: 120 }], 80), 16);
});
check('pickKeepQn: nothing suitable -> null', () => {
  assert.strictEqual(pickKeepQn([], 80), null);
  assert.strictEqual(pickKeepQn(null, 80), null);
  assert.strictEqual(pickKeepQn([{ id: 64 }], 32), null);
  assert.strictEqual(pickKeepQn([{ id: 16 }], NaN), null);
});
check('keepRetryDelay: immediate first try, growing waits, then stops', () => {
  assert.strictEqual(keepRetryDelay(0), 0);
  const delays = [];
  let n = 0;
  while (keepRetryDelay(n) != null) delays.push(keepRetryDelay(n++));
  assert.ok(delays.length > 1 && delays.length < 10);
  assert.deepStrictEqual(delays, [...delays].sort((a, b) => a - b));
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

function fakeStorage(initial) {
  const values = new Map(Object.entries(initial || {}));
  const proto = {
    getItem(key) { return values.has(key) ? values.get(key) : null; },
  };
  return {
    storage: Object.create(proto),
    proto,
    set: (key, value) => values.set(key, value),
  };
}

// ---- installAudioOnlyReadPolicy: tab-local virtual config, no storage write ----
check('installAudioOnlyReadPolicy: exposes false without changing stored data', () => {
  const key = 'player';
  const raw = '{"other":1}';
  const fake = fakeStorage({ [key]: raw });
  const restore = installAudioOnlyReadPolicy(fake.storage, fake.proto, key, () => true);
  assert.strictEqual(JSON.parse(fake.storage.getItem(key)).dash_config.audio_only_config.enabled, false);
  restore();
  assert.strictEqual(fake.storage.getItem(key), raw);
});
check('installAudioOnlyReadPolicy: tracks later site updates without persisting false', () => {
  const raw = '{"dash_config":{"audio_only_config":{"enabled":true,"default_time":45}}}';
  const fake = fakeStorage();
  installAudioOnlyReadPolicy(fake.storage, fake.proto, 'player', () => true);
  fake.set('player', raw);
  const viewed = JSON.parse(fake.storage.getItem('player'));
  assert.deepStrictEqual(viewed.dash_config.audio_only_config, { enabled: false, default_time: 45 });
  assert.strictEqual(fake.proto.getItem.call({ other: true }, 'player'), raw);
});
check('installAudioOnlyReadPolicy: dynamically stands down for low quality', () => {
  const fake = fakeStorage({ player: '{"dash_config":{"audio_only_config":{"enabled":true}}}' });
  let enabled = true;
  installAudioOnlyReadPolicy(fake.storage, fake.proto, 'player', () => enabled);
  assert.strictEqual(JSON.parse(fake.storage.getItem('player')).dash_config.audio_only_config.enabled, false);
  enabled = false;
  assert.strictEqual(JSON.parse(fake.storage.getItem('player')).dash_config.audio_only_config.enabled, true);
});
check('installAudioOnlyReadPolicy: restore does not clobber a later wrapper', () => {
  const fake = fakeStorage();
  const restore = installAudioOnlyReadPolicy(fake.storage, fake.proto, 'player', () => true);
  const later = function () { return 'later'; };
  fake.proto.getItem = later;
  restore();
  assert.strictEqual(fake.proto.getItem, later);
});
check('installAudioOnlyReadPolicy: fails open when its policy throws', () => {
  const raw = '{"dash_config":{"audio_only_config":{"enabled":true}}}';
  const fake = fakeStorage({ player: raw });
  installAudioOnlyReadPolicy(fake.storage, fake.proto, 'player', () => { throw new Error('unavailable'); });
  assert.strictEqual(fake.storage.getItem('player'), raw);
});

// ---- exhaustedTrialRecord: opt out of the native timed 1080P preview ----
check('exhaustedTrialRecord: reads as today\'s allowance being used up', () => {
  const now = new Date();
  const record = JSON.parse(exhaustedTrialRecord(now));
  assert.strictEqual(record.date, now.toDateString());
  assert.ok(Number.isInteger(record.count) && record.count >= 5);
});
check('installStorageReadPolicy: virtual trial record, stored value untouched', () => {
  const key = 'bpx_high_quality_startup';
  const fake = fakeStorage();
  const restore = installStorageReadPolicy(
    fake.storage, fake.proto, key, () => exhaustedTrialRecord(new Date()), () => true,
  );
  assert.ok(JSON.parse(fake.storage.getItem(key)).count >= 5);
  assert.strictEqual(fake.storage.getItem('other'), null);
  restore();
  assert.strictEqual(fake.storage.getItem(key), null);
});

// ---- isHighPlaybackActive: live trial-guard state, not stale injection state ----
check('isHighPlaybackActive: explicit low qn wins over old HD frames', () => {
  assert.strictEqual(isHighPlaybackActive({ realQ: 16, nowQ: 16 }, 1920, 1080), false);
});
check('isHighPlaybackActive: selected HD survives low-resolution ABR startup', () => {
  assert.strictEqual(isHighPlaybackActive({ newQ: 0, realQ: 80 }, 640, 360), true);
  assert.strictEqual(isHighPlaybackActive({ newQ: 0, realQ: 80 }, 1920, 1080), true);
});
check('isHighPlaybackActive: any reliable low signal fails open', () => {
  assert.strictEqual(isHighPlaybackActive({ newQ: 80, realQ: 16, nowQ: 16 }, 1920, 1080), false);
  assert.strictEqual(isHighPlaybackActive({ newQ: 16, realQ: 80, nowQ: 80 }, 1920, 1080), false);
});
check('isHighPlaybackActive: falls back to dimensions only when qn is unknown', () => {
  assert.strictEqual(isHighPlaybackActive({ realQ: 64, nowQ: 0 }, 0, 0), true);
  assert.strictEqual(isHighPlaybackActive({ realQ: 32, nowQ: 80 }, 0, 0), false);
  assert.strictEqual(isHighPlaybackActive(null, 1280, 720), true);
  assert.strictEqual(isHighPlaybackActive(null, 854, 480), false);
  assert.strictEqual(isHighPlaybackActive(null, 480, 854), false);
});

console.log('\n' + passed + ' checks passed');
