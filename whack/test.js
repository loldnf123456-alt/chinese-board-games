'use strict';
/* 打仓鼠 logic.js 单元测试：node test.js */
const L = require('./logic.js');

let count = 0;
let failures = 0;
function ok(cond, name) {
  count++;
  if (!cond) {
    failures++;
    console.error('FAIL: ' + name);
  }
}
function eq(actual, expected, name) {
  ok(actual === expected, name + ' (expected ' + expected + ', got ' + actual + ')');
}
function seeded(seed) {
  let x = seed >>> 0;
  return function () {
    x = (x * 1103515245 + 12345) % 2147483648;
    return x / 2147483648;
  };
}

/* ---- 初始与难度曲线 ---- */
{
  const s = L.createGame();
  eq(s.status, 'ready', '初始 ready');
  eq(s.score, 0, '初始 0 分');
  eq(L.timeLeft(s), 60000, '默认 60 秒');
  eq(L.createGame({ duration: 30000 }).duration, 30000, '可自定义时长');

  const early = L.difficulty(0, 60000);
  const late = L.difficulty(60000, 60000);
  ok(late.spawnInterval < early.spawnInterval, '后期冒头更密');
  ok(late.upTime < early.upTime, '后期停留更短');
  ok(late.maxMoles > early.maxMoles, '后期同屏更多');
  eq(early.maxMoles, 2, '前期同屏最多 2 只');
  eq(late.maxMoles, 4, '后期同屏最多 4 只');
}

/* ---- 冒头与缩回 ---- */
{
  const rng = seeded(42);
  let s = L.start(L.createGame());
  eq(s.status, 'playing', 'start 后 playing');
  let sawMole = false;
  let maxConcurrent = 0;
  let withinCap = true;
  let holesValid = true;
  for (let t = 0; t < 10000; t += 50) {
    s = L.tick(s, 50, rng);
    const n = Object.keys(s.moles).length;
    if (n > 0) sawMole = true;
    maxConcurrent = Math.max(maxConcurrent, n);
    if (n > 4) withinCap = false;
    for (const h of Object.keys(s.moles)) {
      if (!(+h >= 0 && +h < 9)) holesValid = false;
    }
  }
  ok(withinCap, '同屏地鼠不超过上限');
  ok(holesValid, '地鼠洞号全部合法');
  ok(sawMole, '地鼠会冒头');
  ok(maxConcurrent >= 2, '会出现多只同屏');
}
{
  // 地鼠停留到期自动缩回（不敲）
  const rng = seeded(7);
  let s = L.start(L.createGame());
  // 先 tick 到有地鼠
  let guard = 0;
  while (Object.keys(s.moles).length === 0 && guard++ < 100) s = L.tick(s, 50, rng);
  const hole = Object.keys(s.moles)[0];
  ok(hole !== undefined, '冒出一只地鼠');
  // 继续 tick 超过停留时间，该洞应清空或换新（age 归零）
  const upTime = s.moles[hole].upTime;
  s = L.tick(s, upTime + 100, rng);
  ok(!s.moles[hole] || s.moles[hole].age < upTime, '到期地鼠缩回');
}

/* ---- 敲击计分 ---- */
{
  let s = L.start(L.createGame());
  s.moles = { 4: { golden: false, age: 0, upTime: 1000 } };
  const r = L.whack(s, 4);
  eq(r.result, 'hit', '打中普通地鼠');
  eq(r.gained, 10, '普通地鼠 +10');
  eq(r.state.score, 10, '分数累加');
  eq(r.state.hits, 1, 'hits 计数');
  eq(r.state.combo, 1, '连击 +1');
  ok(!r.state.moles[4], '打中后地鼠消失');
  ok(s.moles[4], 'whack 不改原 state');

  let g = L.start(L.createGame());
  g.moles = { 0: { golden: true, age: 0, upTime: 1000 } };
  const rg = L.whack(g, 0);
  eq(rg.result, 'golden', '打中金地鼠');
  eq(rg.gained, 30, '金地鼠 +30');
}
{
  // 打空扣分断连击，分数不低于 0
  let s = L.start(L.createGame());
  s.score = 25; s.combo = 5;
  const r = L.whack(s, 3);
  eq(r.result, 'miss', '打空判定');
  eq(r.state.score, 23, '打空扣 2 分');
  eq(r.state.combo, 0, '打空断连击');
  eq(r.state.misses, 1, 'misses 计数');

  let poor = L.start(L.createGame());
  poor.score = 1;
  eq(L.whack(poor, 0).state.score, 0, '分数下限 0');
}
{
  // 连击奖励：连打 10 只，第 10 只额外 +20
  let s = L.start(L.createGame());
  let total = 0;
  for (let i = 0; i < 10; i++) {
    s.moles = { 0: { golden: false, age: 0, upTime: 1000 } };
    const r = L.whack(s, 0);
    total += r.gained;
    s = r.state;
  }
  eq(total, 10 * 10 + 20, '连击 10 次总分含奖励');
  eq(s.bestCombo, 10, 'bestCombo 记录');
}
{
  // 非法敲击
  const ready = L.createGame();
  eq(L.whack(ready, 0).result, null, '未开始敲击无效');
  const playing = L.start(L.createGame());
  eq(L.whack(playing, 9).result, null, '洞号越界无效');
  eq(L.whack(playing, -1).result, null, '洞号负数无效');
}

/* ---- 计时结束 ---- */
{
  const rng = seeded(3);
  let s = L.start(L.createGame({ duration: 5000 }));
  for (let t = 0; t < 6000; t += 100) s = L.tick(s, 100, rng);
  eq(s.status, 'over', '时间到结束');
  eq(L.timeLeft(s), 0, '剩余时间 0');
  eq(Object.keys(s.moles).length, 0, '结束时清空地鼠');
  eq(L.whack(s, 0).result, null, '结束后敲击无效');
  const after = L.tick(s, 1000, rng);
  eq(after.elapsed, s.elapsed, '结束后 tick 不再推进');
}

/* ---- 整局模拟自洽 ---- */
for (let seed = 1; seed <= 5; seed++) {
  const rng = seeded(seed * 1234567);
  let s = L.start(L.createGame());
  let consistent = true;
  while (s.status === 'playing') {
    s = L.tick(s, 50, rng);
    // 随机敲一个洞（有时敲有鼠的）
    const holes = Object.keys(s.moles).map(Number);
    if (holes.length && rng() < 0.7) {
      s = L.whack(s, holes[Math.floor(rng() * holes.length)]).state;
    } else if (rng() < 0.3) {
      s = L.whack(s, Math.floor(rng() * 9)).state;
    }
    if (s.score < 0) consistent = false;
    if (s.combo > s.hits) consistent = false;
  }
  ok(consistent, '整局模拟 seed=' + seed + ' 分数/连击自洽');
  ok(s.hits > 20, '整局模拟 seed=' + seed + ' 能打中不少地鼠（' + s.hits + '）');
  ok(s.score > 0, '整局模拟 seed=' + seed + ' 得分 >0（' + s.score + '）');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
