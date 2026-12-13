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
  eq(s.bullets.length, 3, '自动开火散射三发');
  const y0 = s.bullets[0].y;
  s = L.tick(s, 0.1, {}, rng);
  ok(s.bullets.some(b => b.y < y0), '子弹向上飞');
  // 散射初始 3 方向
  let p = playing();
  p.spawnTimer = 999;
  p = L.tick(p, 0.01, {}, rng);
  eq(p.bullets.length, 3, '散射初始一次三发');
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
  s.powerups = [{ x: s.player.x, y: s.player.y, kind: 'red' }];
  s = L.tick(s, 0.016, {}, seeded(13));
  eq(s.player.weaponLevel, 2, '吃红道具散射升 2 级');
  eq(s.score, 50, '吃道具 +50');
  eq(s.powerups.length, 0, '道具被吃掉');
  // 受伤掉一级火力
  s.player.invincible = 0;
  s.enemies = [enemy('scout', s.player.x, s.player.y)];
  s = L.tick(s, 0.016, {}, seeded(13));
  eq(s.player.weaponLevel, 1, '受伤掉一级火力');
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


/* ---- 双主武器：升级/切换 ---- */
{
  let s = playing();
  eq(s.player.weapon, 'scatter', '初始红散射');
  eq(s.player.weaponLevel, 1, '初始 1 级');
  eq(s.bombs, 3, '开局 3 颗炸弹');
  s = L.applyPickup(s, 'red');
  eq(s.player.weaponLevel, 2, '同色升级');
  for (let i = 0; i < 6; i++) s = L.applyPickup(s, 'red');
  eq(s.player.weaponLevel, 5, '主武器上限 5 级');
  s = L.applyPickup(s, 'blue');
  eq(s.player.weapon, 'laser', '异色切换激光');
  eq(s.player.weaponLevel, 4, '切换保留等级-1');
  s = L.applyPickup(s, 'blue');
  eq(s.player.weaponLevel, 5, '激光同色升级');
  s = L.applyPickup(s, 'red');
  eq(s.player.weapon, 'scatter', '切回散射');
  // 散射 5 级 7 方向，激光穿透高伤
  let a = playing(); a.spawnTimer = 999; a.player.weaponLevel = 5;
  a = L.tick(a, 0.01, {}, seeded(21));
  eq(a.bullets.length, 7, '散射 5 级七方向');
  let b = playing(); b.spawnTimer = 999; b.player.weapon = 'laser'; b.player.weaponLevel = 3;
  b = L.tick(b, 0.01, {}, seeded(21));
  eq(b.bullets.length, 1, '激光单发');
  eq(b.bullets[0].dmg, 3, '激光伤害=等级');
  ok(b.bullets[0].pierce, '激光穿透');
  // 激光穿透打穿两架
  let c = playing(); c.spawnTimer = 999; c.player.fireTimer = 999;
  c.enemies = [enemy('scout', 180, 200), enemy('scout', 180, 240)];
  c.bullets = [{ x: 180, y: 245, vx: 0, vy: -650, dmg: 3, pierce: true, kind: 'laser' }];
  c = L.tick(c, 0.016, {}, seeded(22));
  ok(c.kills >= 1, '激光穿透命中');
}

/* ---- 双副武器 M/H ---- */
{
  let s = playing();
  eq(s.player.sub, null, '初始无副武器');
  s = L.applyPickup(s, 'M');
  eq(s.player.sub, 'M', '拾取 M 直线导弹');
  eq(s.player.subLevel, 1, '副武器 1 级');
  s = L.applyPickup(s, 'M');
  eq(s.player.subLevel, 2, 'M 同型升级');
  s = L.applyPickup(s, 'H');
  eq(s.player.sub, 'H', '切换 H 追踪');
  eq(s.player.subLevel, 2, '副武器切换保留等级');
  for (let i = 0; i < 4; i++) s = L.applyPickup(s, 'H');
  eq(s.player.subLevel, 3, '副武器上限 3 级');
  // M 自动发射直线导弹
  let m = playing(); m.spawnTimer = 999; m.player.sub = 'M'; m.player.subLevel = 2; m.player.subTimer = 0;
  m = L.tick(m, 0.01, {}, seeded(23));
  eq(m.missiles.length, 2, 'M 按等级发射导弹数');
  ok(m.missiles.every(x => x.kind === 'M' && x.dmg === 3), 'M 导弹单点高伤');
  // H 追踪索敌：导弹朝敌机转向
  let h = playing(); h.spawnTimer = 999; h.player.fireTimer = 999;
  h.enemies = [enemy('scout', 300, 150)];
  h.missiles = [{ x: 180, y: 400, vx: 0, vy: -220, kind: 'H', dmg: 2 }];
  const vx0 = h.missiles[0].vx;
  h = L.tick(h, 0.05, {}, seeded(24));
  ok(h.missiles.length === 0 || h.missiles[0].vx > vx0, 'H 导弹向右侧敌机转向');
  // H 导弹击毁敌机
  let h2 = playing(); h2.spawnTimer = 999; h2.player.fireTimer = 999;
  h2.enemies = [enemy('weaver', 180, 300)];
  h2.missiles = [{ x: 180, y: 310, vx: 0, vy: -220, kind: 'H', dmg: 2 }];
  h2 = L.tick(h2, 0.016, {}, seeded(24));
  eq(h2.enemies.length, 0, 'H 导弹击毁摇摆机');
  eq(h2.score, 200, '导弹击毁得分');
  // 死亡副武器降级
  let d = playing(); d.spawnTimer = 999; d.player.sub = 'M'; d.player.subLevel = 1; d.player.subTimer = 999;
  d.enemies = [enemy('scout', d.player.x, d.player.y)];
  d = L.tick(d, 0.016, {}, seeded(25));
  eq(d.player.sub, null, '死亡副武器掉光');
}

/* ---- 炸弹库存与效果 ---- */
{
  let s = playing();
  s.enemies = [enemy('scout', 100, 100), enemy('gunship', 260, 120)];
  s.enemyBullets = [{ x: 180, y: 300, vx: 0, vy: 170 }];
  const before = s.score;
  s = L.useBomb(s);
  eq(s.bombs, 2, '炸弹库存 -1');
  eq(s.enemies.length, 0, '炸弹清屏敌机');
  eq(s.enemyBullets.length, 0, '炸弹清除敌弹');
  eq(s.score, before + 600, '炸弹击毁得分');
  ok(s.bombFlash > 0, '炸弹闪光标记');
  // 库存为 0 无效
  let z = playing(); z.bombs = 0; z.enemies = [enemy('scout', 100, 100)];
  z = L.useBomb(z);
  eq(z.enemies.length, 1, '无炸弹释放无效');
  // 拾取补给上限 7
  let p = playing(); p.bombs = 7;
  p = L.applyPickup(p, 'bomb');
  eq(p.bombs, 7, '炸弹上限 7');
  // input.skill 触发
  let t = playing(); t.spawnTimer = 999; t.enemies = [enemy('scout', 100, 100)];
  t = L.tick(t, 0.016, { skill: 'bomb' }, seeded(26));
  eq(t.bombs, 2, 'tick 技能输入放炸弹');
  eq(t.enemies.length, 0, 'tick 炸弹清屏');
}

/* ---- 护盾 ---- */
{
  let s = playing(); s.spawnTimer = 999;
  s = L.applyPickup(s, 'shield');
  ok(s.player.shield, '拾取护盾');
  s.enemies = [enemy('scout', s.player.x, s.player.y)];
  s = L.tick(s, 0.016, {}, seeded(27));
  eq(s.lives, 3, '护盾抵挡不掉命');
  eq(s.player.shield, false, '护盾消耗');
  ok(s.player.invincible > 0, '护盾破后短暂无敌');
}

/* ---- Boss：生成/部位/阶段/结算 ---- */
{
  ok(L.isBossWave(5) && L.isBossWave(10) && !L.isBossWave(4), '每 5 波 Boss');
  let s = playing();
  s.time = 79.95; s.spawnTimer = 999;
  s = L.tick(s, 0.1, {}, seeded(28));
  ok(s.boss, '第 5 波 Boss 生成');
  eq(s.boss.level, 1, 'Boss 1 级');
  eq(s.boss.parts.length, 2, 'Boss 双炮塔');
  ok(s.boss.maxHp >= 100, 'Boss 大血量');
  // 同一波不重复生成
  const hp = s.boss.hp;
  s.boss = null;
  s = L.tick(s, 0.1, {}, seeded(28));
  eq(s.boss, null, '同波 Boss 不重复刷');
  // Boss 入场后横向移动 + 弹幕
  let b = playing(); b.time = 80; b.spawnTimer = 999;
  b = L.tick(b, 0.016, {}, seeded(29));
  for (let i = 0; i < 60 * 4; i++) { b = L.tick(b, 1 / 60, {}, seeded(29)); b.lives = 3; b.status = 'playing'; }
  ok(b.boss && b.boss.entered, 'Boss 入场完成');
  ok(b.enemyBullets.length > 0, 'Boss 释放弹幕');
  // 阶段
  eq(L.bossPhase({ hp: 100, maxHp: 140 }), 1, '半血以上一阶段');
  eq(L.bossPhase({ hp: 70, maxHp: 140 }), 2, '半血二阶段');
  // 打掉炮塔
  let c = playing(); c.time = 80; c.spawnTimer = 999; c.player.fireTimer = 999;
  c = L.tick(c, 0.016, {}, seeded(30));
  c.boss.entered = true; c.boss.y = 92; c.boss.x = 180;
  const part = c.boss.parts[0];
  part.hp = 1;
  c.bullets = [{ x: 180 + part.dx, y: 92 + part.dy + 8, vx: 0, vy: -520, dmg: 1, pierce: false, kind: 'shot' }];
  const sc0 = c.score;
  c = L.tick(c, 0.016, {}, seeded(30));
  ok(c.boss.parts[0].hp <= 0, '炮塔可打掉');
  eq(c.score, sc0 + 1000, '打掉炮塔 +1000');
  // 炸弹打 Boss
  const bhp = c.boss.hp;
  c = L.useBomb(c);
  eq(c.boss.hp, bhp - 50, '炸弹对 Boss 大伤害');
  // 击毁结算：大额分 + 掉落
  let k = playing(); k.time = 80; k.spawnTimer = 999; k.player.fireTimer = 999;
  k = L.tick(k, 0.016, {}, seeded(31));
  k.boss.entered = true; k.boss.y = 92; k.boss.x = 180; k.boss.hp = 1;
  k.bullets = [{ x: 180, y: 130, vx: 0, vy: -520, dmg: 1, pierce: false, kind: 'shot' }];
  const ks = k.score;
  k = L.tick(k, 0.016, {}, seeded(31));
  eq(k.boss, null, 'Boss 击毁');
  eq(k.score, ks + 5000, 'Boss 击毁大额分');
  ok(k.powerups.some(p => p.kind === 'bomb'), 'Boss 掉炸弹补给');
  eq(k.powerups.length, 3, 'Boss 掉三件道具');
  // Boss 在场刷怪降低：同时间对比
  function spawnCount(withBoss) {
    let g = playing(); g.time = withBoss ? 80 : 60;
    if (withBoss) { g = L.tick(g, 0.016, {}, seeded(32)); }
    let n = 0;
    for (let t = 0; t < 20; t += 0.1) {
      const before2 = g.enemies.length;
      g = L.tick(g, 0.1, {}, seeded(32));
      if (g.enemies.length > before2) n += g.enemies.length - before2;
      g.enemies = []; g.enemyBullets = []; g.lives = 3; g.status = 'playing';
      if (g.boss) { g.boss.hp = g.boss.maxHp; }
    }
    return n;
  }
  ok(spawnCount(true) < spawnCount(false), 'Boss 在场刷怪降低');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
