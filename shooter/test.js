'use strict';
/* 打飞机 logic.js 单元测试：node test.js */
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
function playing() { return L.start(L.createGame()); }
function enemy(type, x, y, hp) {
  const spec = L.ENEMY_TYPES[type];
  return { type, x, y, hp: hp || spec.hp, maxHp: spec.hp, r: spec.r, age: 0, shootTimer: 99, seed: 0 };
}

/* ---- 初始与波次 ---- */
{
  const s = L.createGame();
  eq(s.status, 'ready', '初始 ready');
  eq(s.lives, 3, '初始 3 条命');
  eq(s.player.x, L.W / 2, '玩家居中');
  eq(s.wave, 1, '初始第 1 波');

  const w1 = L.waveParams(1);
  const w5 = L.waveParams(5);
  const w20 = L.waveParams(20);
  ok(w5.spawnInterval < w1.spawnInterval, '波次越高刷怪越密');
  ok(w5.speedMul > w1.speedMul, '波次越高敌机越快');
  ok(w20.spawnInterval >= 0.35, '刷怪间隔有下限');
  ok(w20.gunshipChance > w1.gunshipChance, '后期炮舰更多');
}

/* ---- 玩家移动 ---- */
{
  const rng = seeded(1);
  let s = playing();
  const x0 = s.player.x;
  s = L.tick(s, 0.5, { dx: 1, dy: 0 }, rng);
  ok(s.player.x > x0, '向右移动');
  // 边界钳制
  for (let i = 0; i < 20; i++) s = L.tick(s, 0.5, { dx: 1, dy: 1 }, rng);
  ok(s.player.x <= L.W - L.PLAYER_R, '不超出右边界');
  ok(s.player.y <= L.H - L.PLAYER_R, '不超出下边界');
  for (let i = 0; i < 40; i++) s = L.tick(s, 0.5, { dx: -1, dy: -1 }, rng);
  ok(s.player.x >= L.PLAYER_R, '不超出左边界');
  ok(s.player.y >= L.PLAYER_R, '不超出上边界');
}
{
  // 触屏目标点移动
  let s = playing();
  s = L.tick(s, 0.1, { targetX: 60, targetY: 400 }, seeded(2));
  ok(s.player.x < L.W / 2, '向目标点移动');
}

/* ---- 开火与子弹 ---- */
{
  const rng = seeded(3);
  let s = playing();
  s.spawnTimer = 999; // 隔离刷怪
  s = L.tick(s, 0.01, {}, rng);
  eq(s.bullets.length, 1, '自动开火一发');
  const y0 = s.bullets[0].y;
  s = L.tick(s, 0.1, {}, rng);
  ok(s.bullets.some(b => b.y < y0), '子弹向上飞');
  // 双发强化
  let p = playing();
  p.spawnTimer = 999;
  p.player.power = 2;
  p = L.tick(p, 0.01, {}, rng);
  eq(p.bullets.length, 2, '双发强化一次两发');
  // 子弹飞出屏幕被清理
  let c = playing();
  c.spawnTimer = 999;
  c.bullets = [{ x: 180, y: 5, vx: 0, vy: -520 }];
  c.player.fireTimer = 999;
  c = L.tick(c, 0.1, {}, rng);
  eq(c.bullets.length, 0, '出界子弹清理');
}

/* ---- 刷怪 ---- */
{
  const rng = seeded(4);
  let s = playing();
  let spawned = 0;
  let typesValid = true;
  for (let t = 0; t < 30; t += 0.1) {
    const before = s.enemies.length;
    s = L.tick(s, 0.1, {}, rng);
    if (s.enemies.length > before) spawned += s.enemies.length - before;
    s.enemies.forEach(e => { if (!L.ENEMY_TYPES[e.type]) typesValid = false; });
    s.enemies = []; // 清空防撞机干扰计数
    s.enemyBullets = [];
    s.lives = 3; s.status = 'playing';
  }
  ok(spawned >= 15, '30 秒刷出足够敌机（' + spawned + '）');
  ok(typesValid, '敌机类型合法');
  ok(s.wave >= 2, '20 秒后进入第 2 波');
}

/* ---- 碰撞：子弹打敌机 ---- */
{
  let s = playing();
  s.spawnTimer = 999;
  s.player.fireTimer = 999;
  s.enemies = [enemy('scout', 180, 200)];
  s.bullets = [{ x: 180, y: 210, vx: 0, vy: -520 }];
  s = L.tick(s, 0.016, {}, seeded(5));
  eq(s.enemies.length, 0, '侦察机一发击毁');
  eq(s.score, 100, '击毁侦察机 +100');
  eq(s.kills, 1, 'kills 计数');
  eq(s.bullets.length, 0, '命中子弹消失');
}
{
  // 炮舰 5 血，打 4 发不死
  let s = playing();
  s.spawnTimer = 999;
  s.player.fireTimer = 999;
  s.enemies = [enemy('gunship', 180, 200)];
  for (let i = 0; i < 4; i++) {
    s.bullets = [{ x: 180, y: s.enemies[0].y + 10, vx: 0, vy: -520 }];
    s = L.tick(s, 0.016, {}, seeded(6));
  }
  eq(s.enemies.length, 1, '炮舰挨 4 发未死');
  eq(s.enemies[0].hp, 1, '炮舰剩 1 血');
  s.bullets = [{ x: 180, y: s.enemies[0].y + 10, vx: 0, vy: -520 }];
  s = L.tick(s, 0.016, {}, seeded(6));
  eq(s.enemies.length, 0, '炮舰第 5 发击毁');
  eq(s.score, 500, '击毁炮舰 +500');
}
{
  // 打偏不命中
  let s = playing();
  s.spawnTimer = 999;
  s.player.fireTimer = 999;
  s.enemies = [enemy('scout', 60, 200)];
  s.bullets = [{ x: 300, y: 210, vx: 0, vy: -520 }];
  s = L.tick(s, 0.016, {}, seeded(7));
  eq(s.enemies.length, 1, '打偏敌机存活');
  eq(s.score, 0, '打偏不得分');
}

/* ---- 碰撞：玩家受伤 ---- */
{
  let s = playing();
  s.spawnTimer = 999;
  s.enemies = [enemy('scout', s.player.x, s.player.y)];
  s = L.tick(s, 0.016, {}, seeded(8));
  eq(s.lives, 2, '撞敌机掉一条命');
  ok(s.player.invincible > 0, '受伤后无敌');
  eq(s.enemies.length, 0, '撞上的敌机同归于尽');
  // 无敌期间再撞不掉命
  s.enemies = [enemy('scout', s.player.x, s.player.y)];
  s = L.tick(s, 0.016, {}, seeded(8));
  eq(s.lives, 2, '无敌期间不掉命');
}
{
  let s = playing();
  s.spawnTimer = 999;
  s.enemyBullets = [{ x: s.player.x, y: s.player.y, vx: 0, vy: 170 }];
  s = L.tick(s, 0.016, {}, seeded(9));
  eq(s.lives, 2, '中敌弹掉一条命');
  eq(s.enemyBullets.length, 0, '命中敌弹消失');
}
{
  // 命用完游戏结束
  let s = playing();
  s.lives = 1;
  s.spawnTimer = 999;
  s.enemies = [enemy('scout', s.player.x, s.player.y)];
  s = L.tick(s, 0.016, {}, seeded(10));
  eq(s.status, 'over', '命用完结束');
  const after = L.tick(s, 1, {}, seeded(10));
  eq(after.time, s.time, '结束后 tick 不推进');
}
{
  // 敌机飞出底边不扣命
  let s = playing();
  s.spawnTimer = 999;
  s.enemies = [enemy('scout', 60, L.H + 30)];
  s = L.tick(s, 0.5, {}, seeded(11));
  eq(s.lives, 3, '漏怪不扣命');
  eq(s.enemies.length, 0, '出界敌机清理');
}

/* ---- 炮舰射击与强化道具 ---- */
{
  let s = playing();
  s.spawnTimer = 999;
  const g = enemy('gunship', 180, 100);
  g.shootTimer = 0.01;
  s.enemies = [g];
  s = L.tick(s, 0.05, {}, seeded(12));
  eq(s.enemyBullets.length, 1, '炮舰向玩家射击');
  ok(s.enemyBullets[0].vy > 0, '敌弹朝下（玩家方向）');
}
{
  let s = playing();
  s.spawnTimer = 999;
  s.powerups = [{ x: s.player.x, y: s.player.y }];
  s = L.tick(s, 0.016, {}, seeded(13));
  eq(s.player.power, 2, '吃强化变双发');
  eq(s.score, 50, '吃强化 +50');
  eq(s.powerups.length, 0, '强化道具被吃掉');
  // 受伤掉强化
  s.player.invincible = 0;
  s.enemies = [enemy('scout', s.player.x, s.player.y)];
  s = L.tick(s, 0.016, {}, seeded(13));
  eq(s.player.power, 1, '受伤强化消失');
}

/* ---- 不变性 ---- */
{
  const s = playing();
  const x0 = s.player.x;
  L.tick(s, 0.5, { dx: 1, dy: 0 }, seeded(14));
  eq(s.player.x, x0, 'tick 不改原 state');
  eq(s.time, 0, 'tick 不改原时间');
}

/* ---- 整局模拟自洽（自动躲避的简单 AI 玩家） ---- */
for (let seed = 1; seed <= 3; seed++) {
  const rng = seeded(seed * 987654);
  let s = playing();
  let consistent = true;
  for (let t = 0; t < 60 * 60 && s.status === 'playing'; t++) {
    // 简单走位：追最近敌机横坐标打它
    let input = {};
    if (s.enemies.length) {
      const target = s.enemies.reduce((a, b) => (b.y > a.y ? b : a));
      input = { targetX: target.x, targetY: L.H - 60 };
    }
    s = L.tick(s, 1 / 60, input, rng);
    if (s.lives < 0 || s.lives > 3) consistent = false;
    if (s.score < 0) consistent = false;
    if (s.player.x < 0 || s.player.x > L.W || s.player.y < 0 || s.player.y > L.H) consistent = false;
    if (s.enemies.some(e => e.hp <= 0)) consistent = false;
  }
  ok(consistent, '整局模拟 seed=' + seed + ' 状态自洽');
  ok(s.kills > 5, '整局模拟 seed=' + seed + ' 有击毁（' + s.kills + ' 架，得分 ' + s.score + '）');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
