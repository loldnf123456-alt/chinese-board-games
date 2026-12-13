'use strict';
/*
 * 打飞机（vertical shooter）纯逻辑，浏览器与 Node 通用，零依赖。
 * 逻辑坐标 360×540。武器系统借鉴经典街机纵版射击的机制（原创实现）：
 * - 双主武器：红=散射（扇形多方向）、蓝=激光（直线高伤穿透）。
 *   拾取同色道具升级（上限 5 级），拾取异色切换并保留等级-1（最低 1）。
 * - 双副武器：M=直线导弹（单点高伤）、H=追踪导弹（自动索敌），上限 3 级，自动发射。
 * - 炸弹库存制：开局 3 颗、上限 7，全屏伤害 + 清除所有敌弹。
 * - 护盾为稀有拾取，抵挡一次伤害。
 * - 每 5 波一个 Boss：大体积、两侧炮塔可单独打掉、扇形散射+瞄准连射、
 *   半血进入二阶段（移动加速、弹幕加密）。Boss 在场时普通刷怪大幅降低。
 * 玩家 3 条命；死亡掉 1 级主武器（最低 1 级）、副武器降 1 级。
 */

var W = 360;
var H = 540;
var PLAYER_R = 14;
var PLAYER_SPEED = 300;
var BULLET_SPEED = 520;
var FIRE_INTERVAL = 0.16;
var MAX_WEAPON_LEVEL = 5;
var MAX_SUB_LEVEL = 3;
var MAX_BOMBS = 7;
var BOMB_BOSS_DAMAGE = 50;
var ENEMY_TYPES = {
  scout: { hp: 1, speed: 110, r: 14, score: 100 },
  weaver: { hp: 2, speed: 90, r: 15, score: 200 },
  gunship: { hp: 5, speed: 45, r: 22, score: 500 }
};
var DROP_KINDS = ['red', 'blue', 'M', 'H', 'bomb', 'shield'];

function createGame() {
  return {
    status: 'ready',
    time: 0, score: 0, kills: 0, lives: 3,
    player: {
      x: W / 2, y: H - 60, invincible: 0, fireTimer: 0,
      weapon: 'scatter', weaponLevel: 1,
      sub: null, subLevel: 0, subTimer: 0,
      shield: false
    },
    bombs: 3,
    bombFlash: 0,
    bullets: [],        // {x,y,vx,vy,dmg,pierce,kind}
    missiles: [],       // {x,y,vx,vy,kind:'M'|'H',dmg}
    enemies: [],
    enemyBullets: [],
    powerups: [],       // {x,y,kind}
    boss: null,
    lastBossWave: 0,
    spawnTimer: 0.5,
    wave: 1
  };
}

function cloneGame(state) {
  var p = state.player;
  return {
    status: state.status, time: state.time, score: state.score,
    kills: state.kills, lives: state.lives,
    player: {
      x: p.x, y: p.y, invincible: p.invincible, fireTimer: p.fireTimer,
      weapon: p.weapon, weaponLevel: p.weaponLevel,
      sub: p.sub, subLevel: p.subLevel, subTimer: p.subTimer,
      shield: p.shield
    },
    bombs: state.bombs, bombFlash: state.bombFlash,
    bullets: state.bullets.map(function (b) {
      return { x: b.x, y: b.y, vx: b.vx, vy: b.vy, dmg: b.dmg || 1, pierce: !!b.pierce, kind: b.kind || 'shot' };
    }),
    missiles: state.missiles.map(function (m) {
      return { x: m.x, y: m.y, vx: m.vx, vy: m.vy, kind: m.kind, dmg: m.dmg };
    }),
    enemies: state.enemies.map(function (e) {
      return { type: e.type, x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp, r: e.r, age: e.age, shootTimer: e.shootTimer, seed: e.seed };
    }),
    enemyBullets: state.enemyBullets.map(function (b) { return { x: b.x, y: b.y, vx: b.vx, vy: b.vy }; }),
    powerups: state.powerups.map(function (p2) { return { x: p2.x, y: p2.y, kind: p2.kind || 'red' }; }),
    boss: state.boss ? cloneBoss(state.boss) : null,
    lastBossWave: state.lastBossWave,
    spawnTimer: state.spawnTimer,
    wave: state.wave
  };
}

function cloneBoss(b) {
  return {
    x: b.x, y: b.y, vx: b.vx, hp: b.hp, maxHp: b.maxHp, r: b.r,
    level: b.level, age: b.age, entered: b.entered,
    fanTimer: b.fanTimer, aimTimer: b.aimTimer, burstLeft: b.burstLeft, burstTimer: b.burstTimer,
    parts: b.parts.map(function (pt) {
      return { id: pt.id, dx: pt.dx, dy: pt.dy, hp: pt.hp, maxHp: pt.maxHp, r: pt.r, shootTimer: pt.shootTimer };
    })
  };
}

function start(state) {
  var next = cloneGame(state);
  next.status = 'playing';
  return next;
}

function waveParams(wave) {
  return {
    spawnInterval: Math.max(0.35, 1.1 - (wave - 1) * 0.09),
    speedMul: 1 + (wave - 1) * 0.04,
    gunshipChance: Math.min(0.22, 0.05 + wave * 0.015),
    weaverChance: Math.min(0.4, 0.2 + wave * 0.02)
  };
}

function isBossWave(wave) { return wave > 0 && wave % 5 === 0; }

function spawnBoss(state) {
  var level = state.wave / 5;
  var hp = 140 + (level - 1) * 100;
  var partHp = 30 + (level - 1) * 15;
  state.boss = {
    x: W / 2, y: -60, vx: 55, hp: hp, maxHp: hp, r: 46,
    level: level, age: 0, entered: false,
    fanTimer: 1.4, aimTimer: 2.0, burstLeft: 0, burstTimer: 0,
    parts: [
      { id: 'left', dx: -54, dy: 14, hp: partHp, maxHp: partHp, r: 17, shootTimer: 1.2 },
      { id: 'right', dx: 54, dy: 14, hp: partHp, maxHp: partHp, r: 17, shootTimer: 1.7 }
    ]
  };
  state.lastBossWave = state.wave;
}

function bossPhase(boss) { return boss.hp <= boss.maxHp / 2 ? 2 : 1; }

function spawnEnemy(state, rng) {
  var params = waveParams(state.wave);
  var roll = rng();
  var type = roll < params.gunshipChance ? 'gunship'
    : roll < params.gunshipChance + params.weaverChance ? 'weaver' : 'scout';
  var spec = ENEMY_TYPES[type];
  var hpBonus = state.wave >= 6 && type !== 'scout' ? 1 : 0;
  state.enemies.push({
    type: type, x: 30 + rng() * (W - 60), y: -30,
    hp: spec.hp + hpBonus, maxHp: spec.hp + hpBonus, r: spec.r,
    age: 0, shootTimer: 1 + rng(), seed: rng() * Math.PI * 2
  });
}

function dist2(a, b) {
  var dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function dropKind(rng) {
  var r = rng();
  if (r < 0.30) return 'red';
  if (r < 0.55) return 'blue';
  if (r < 0.72) return 'M';
  if (r < 0.89) return 'H';
  if (r < 0.96) return 'bomb';
  return 'shield';
}

function maybeDrop(state, e, rng) {
  var chance = e.type === 'gunship' ? 0.6 : 0.08;
  if (rng() < chance) state.powerups.push({ x: e.x, y: e.y, kind: dropKind(rng) });
}

function applyPickup(state, kind) {
  var p = state.player;
  if (kind === 'red' || kind === 'blue') {
    var weapon = kind === 'red' ? 'scatter' : 'laser';
    if (p.weapon === weapon) p.weaponLevel = Math.min(MAX_WEAPON_LEVEL, p.weaponLevel + 1);
    else { p.weapon = weapon; p.weaponLevel = Math.max(1, p.weaponLevel - 1); }
  } else if (kind === 'M' || kind === 'H') {
    if (p.sub === kind) p.subLevel = Math.min(MAX_SUB_LEVEL, p.subLevel + 1);
    else { p.sub = kind; p.subLevel = Math.max(1, p.subLevel); }
  } else if (kind === 'bomb') {
    state.bombs = Math.min(MAX_BOMBS, state.bombs + 1);
  } else if (kind === 'shield') {
    p.shield = true;
  }
  state.score += 50;
}

function hitPlayer(state) {
  var p = state.player;
  if (p.invincible > 0) return;
  if (p.shield) {
    p.shield = false;
    p.invincible = 1.5;
    return;
  }
  state.lives--;
  p.weaponLevel = Math.max(1, p.weaponLevel - 1);
  if (p.sub) {
    p.subLevel--;
    if (p.subLevel <= 0) { p.sub = null; p.subLevel = 0; }
  }
  p.invincible = 2;
  if (state.lives <= 0) state.status = 'over';
}

/* 炸弹：清屏伤害 + 清除所有敌弹。库存不足或非游戏中则无效。 */
function useBomb(state) {
  var next = cloneGame(state);
  if (next.status !== 'playing' || next.bombs <= 0) return next;
  next.bombs--;
  next.bombFlash = 0.35;
  next.enemyBullets = [];
  next.enemies.forEach(function (e) {
    next.score += ENEMY_TYPES[e.type].score;
    next.kills++;
  });
  next.enemies = [];
  if (next.boss) {
    next.boss.parts.forEach(function (pt) { if (pt.hp > 0) pt.hp = Math.max(0, pt.hp - 20); });
    damageBoss(next, BOMB_BOSS_DAMAGE);
  }
  return next;
}

function killBoss(state) {
  var boss = state.boss;
  state.score += 5000 * boss.level;
  state.kills++;
  state.boss = null;
  // 掉落：炸弹补给 + 武器 + 副武器
  state.powerups.push({ x: boss.x - 40, y: boss.y, kind: 'bomb' });
  state.powerups.push({ x: boss.x, y: boss.y, kind: boss.level % 2 ? 'blue' : 'red' });
  state.powerups.push({ x: boss.x + 40, y: boss.y, kind: boss.level % 2 ? 'H' : 'M' });
  state.enemyBullets = [];
}

function damageBoss(state, dmg) {
  if (!state.boss) return;
  state.boss.hp -= dmg;
  if (state.boss.hp <= 0) killBoss(state);
}

function fireMain(state) {
  var p = state.player;
  if (p.weapon === 'laser') {
    state.bullets.push({
      x: p.x, y: p.y - 18, vx: 0, vy: -BULLET_SPEED * 1.25,
      dmg: p.weaponLevel, pierce: true, kind: 'laser'
    });
    if (p.weaponLevel >= 4) {
      state.bullets.push({ x: p.x - 10, y: p.y - 12, vx: 0, vy: -BULLET_SPEED, dmg: 1, pierce: false, kind: 'shot' });
      state.bullets.push({ x: p.x + 10, y: p.y - 12, vx: 0, vy: -BULLET_SPEED, dmg: 1, pierce: false, kind: 'shot' });
    }
  } else {
    var counts = [3, 3, 5, 5, 7];
    var count = counts[p.weaponLevel - 1];
    var spread = 0.16 + p.weaponLevel * 0.05; // 单侧最大偏角 rad
    for (var i = 0; i < count; i++) {
      var t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      var ang = t * spread;
      state.bullets.push({
        x: p.x, y: p.y - 16,
        vx: Math.sin(ang) * BULLET_SPEED, vy: -Math.cos(ang) * BULLET_SPEED,
        dmg: 1, pierce: false, kind: 'shot'
      });
    }
  }
}

function fireSub(state) {
  var p = state.player;
  for (var i = 0; i < p.subLevel; i++) {
    var off = (i - (p.subLevel - 1) / 2) * 22;
    if (p.sub === 'M') {
      state.missiles.push({ x: p.x + off, y: p.y - 8, vx: off * 1.5, vy: -340, kind: 'M', dmg: 3 });
    } else {
      state.missiles.push({ x: p.x + off, y: p.y - 8, vx: off * 4, vy: -220, kind: 'H', dmg: 2 });
    }
  }
}

function nearestTarget(state, from) {
  var best = null, bestD = Infinity;
  state.enemies.forEach(function (e) {
    var d = dist2(from, e);
    if (d < bestD) { bestD = d; best = e; }
  });
  if (state.boss && state.boss.entered) {
    var d2 = dist2(from, state.boss);
    if (d2 < bestD) best = state.boss;
  }
  return best;
}

function bossShoot(state, dt) {
  var boss = state.boss;
  var player = state.player;
  var phase = bossPhase(boss);
  var aliveParts = boss.parts.filter(function (pt) { return pt.hp > 0; }).length;

  // 扇形散射（炮塔全毁后弹数减少）
  boss.fanTimer -= dt;
  if (boss.fanTimer <= 0) {
    boss.fanTimer = phase === 2 ? 1.15 : 1.6;
    var count = (phase === 2 ? 9 : 7) - (2 - aliveParts) * 2;
    for (var i = 0; i < count; i++) {
      var t = count === 1 ? 0 : (i / (count - 1)) * 2 - 1;
      var ang = Math.PI / 2 + t * 0.55;
      var speed = 150;
      state.enemyBullets.push({
        x: boss.x, y: boss.y + 30,
        vx: Math.cos(ang) * speed, vy: Math.sin(ang) * speed
      });
    }
  }
  // 瞄准连射（三连发）
  boss.aimTimer -= dt;
  if (boss.aimTimer <= 0 && boss.burstLeft <= 0) {
    boss.aimTimer = phase === 2 ? 1.7 : 2.3;
    boss.burstLeft = 3;
    boss.burstTimer = 0;
  }
  if (boss.burstLeft > 0) {
    boss.burstTimer -= dt;
    if (boss.burstTimer <= 0) {
      boss.burstTimer = 0.14;
      boss.burstLeft--;
      var dx = player.x - boss.x, dy = player.y - boss.y;
      var len = Math.sqrt(dx * dx + dy * dy) || 1;
      state.enemyBullets.push({ x: boss.x, y: boss.y + 34, vx: dx / len * 210, vy: dy / len * 210 });
    }
  }
  // 炮塔瞄准射击
  boss.parts.forEach(function (pt) {
    if (pt.hp <= 0) return;
    pt.shootTimer -= dt;
    if (pt.shootTimer <= 0) {
      pt.shootTimer = phase === 2 ? 1.5 : 2.0;
      var px = boss.x + pt.dx, py = boss.y + pt.dy;
      var ddx = player.x - px, ddy = player.y - py;
      var l = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
      state.enemyBullets.push({ x: px, y: py + 10, vx: ddx / l * 175, vy: ddy / l * 175 });
    }
  });
}

function tick(state, dt, input, rng) {
  rng = rng || Math.random;
  input = input || {};
  var next = cloneGame(state);
  if (next.status !== 'playing') return next;
  if (input.skill === 'bomb') next = useBomb(next);
  next.time += dt;
  next.wave = 1 + Math.floor(next.time / 20);
  var params = waveParams(next.wave);
  var player = next.player;
  if (next.bombFlash > 0) next.bombFlash -= dt;

  // Boss 生成：每 5 波一次
  if (isBossWave(next.wave) && !next.boss && next.lastBossWave < next.wave) {
    spawnBoss(next);
  }

  // 玩家移动
  if (input.targetX !== undefined) {
    var dx = input.targetX - player.x, dy = input.targetY - player.y;
    var dist = Math.sqrt(dx * dx + dy * dy);
    var maxStep = PLAYER_SPEED * 3.2 * dt;
    if (dist > 1) {
      var stepLen = Math.min(dist, maxStep);
      player.x += dx / dist * stepLen;
      player.y += dy / dist * stepLen;
    }
  } else {
    player.x += (input.dx || 0) * PLAYER_SPEED * dt;
    player.y += (input.dy || 0) * PLAYER_SPEED * dt;
  }
  player.x = Math.max(PLAYER_R, Math.min(W - PLAYER_R, player.x));
  player.y = Math.max(PLAYER_R, Math.min(H - PLAYER_R, player.y));
  if (player.invincible > 0) player.invincible -= dt;

  // 主武器开火
  player.fireTimer -= dt;
  if (player.fireTimer <= 0) {
    player.fireTimer = player.weapon === 'laser' ? 0.13 : FIRE_INTERVAL;
    fireMain(next);
  }
  // 副武器自动发射
  if (player.sub) {
    player.subTimer -= dt;
    if (player.subTimer <= 0) {
      player.subTimer = 0.55;
      fireSub(next);
    }
  }

  // 刷怪（Boss 在场时大幅降低）
  next.spawnTimer -= dt;
  if (next.spawnTimer <= 0) {
    var interval = params.spawnInterval * (next.boss ? 3.5 : 1);
    next.spawnTimer = interval * (0.75 + rng() * 0.5);
    spawnEnemy(next, rng);
  }

  // Boss 移动与攻击
  if (next.boss) {
    var boss = next.boss;
    boss.age += dt;
    if (!boss.entered) {
      boss.y += 55 * dt;
      if (boss.y >= 92) { boss.y = 92; boss.entered = true; }
    } else {
      var speed = bossPhase(boss) === 2 ? 95 : 55;
      boss.x += (boss.vx > 0 ? speed : -speed) * dt;
      if (boss.x > W - 70) { boss.x = W - 70; boss.vx = -Math.abs(boss.vx); }
      if (boss.x < 70) { boss.x = 70; boss.vx = Math.abs(boss.vx); }
      bossShoot(next, dt);
    }
  }

  // 子弹/导弹移动
  next.bullets.forEach(function (b) { b.x += b.vx * dt; b.y += b.vy * dt; });
  next.bullets = next.bullets.filter(function (b) { return b.y > -20 && b.x > -20 && b.x < W + 20; });
  next.missiles.forEach(function (m) {
    if (m.kind === 'H') {
      var target = nearestTarget(next, m);
      if (target) {
        var tdx = target.x - m.x, tdy = target.y - m.y;
        var tl = Math.sqrt(tdx * tdx + tdy * tdy) || 1;
        var steer = 520 * dt;
        m.vx += tdx / tl * steer;
        m.vy += tdy / tl * steer;
        var sp = Math.sqrt(m.vx * m.vx + m.vy * m.vy) || 1;
        var cap = 330;
        if (sp > cap) { m.vx = m.vx / sp * cap; m.vy = m.vy / sp * cap; }
      }
    }
    m.x += m.vx * dt; m.y += m.vy * dt;
  });
  next.missiles = next.missiles.filter(function (m) {
    return m.y > -30 && m.y < H + 30 && m.x > -30 && m.x < W + 30;
  });
  next.enemyBullets.forEach(function (b) { b.x += b.vx * dt; b.y += b.vy * dt; });
  next.enemyBullets = next.enemyBullets.filter(function (b) {
    return b.y < H + 20 && b.y > -20 && b.x > -20 && b.x < W + 20;
  });

  // 敌机移动与射击
  next.enemies.forEach(function (e) {
    e.age += dt;
    var spec = ENEMY_TYPES[e.type];
    e.y += spec.speed * params.speedMul * dt;
    if (e.type === 'weaver') e.x += Math.sin(e.age * 3 + e.seed) * 90 * dt;
    e.x = Math.max(e.r, Math.min(W - e.r, e.x));
    if (e.type === 'gunship' && e.y > 0) {
      e.shootTimer -= dt;
      if (e.shootTimer <= 0) {
        e.shootTimer = 1.6;
        var ddx = player.x - e.x, ddy = player.y - e.y;
        var len = Math.sqrt(ddx * ddx + ddy * ddy) || 1;
        next.enemyBullets.push({ x: e.x, y: e.y + e.r, vx: ddx / len * 170, vy: ddy / len * 170 });
      }
    }
  });
  next.enemies = next.enemies.filter(function (e) { return e.y < H + 40; });

  // 命中判定：子弹/导弹打敌机、Boss 炮塔、Boss 本体
  function hitTargets(proj) {
    // Boss 炮塔优先
    if (next.boss && next.boss.entered) {
      var boss = next.boss;
      for (var i = 0; i < boss.parts.length; i++) {
        var pt = boss.parts[i];
        if (pt.hp <= 0) continue;
        var pc = { x: boss.x + pt.dx, y: boss.y + pt.dy };
        var rr = pt.r + 4;
        if (dist2(proj, pc) < rr * rr) {
          pt.hp -= proj.dmg;
          if (pt.hp <= 0) { next.score += 1000; next.kills++; }
          return true;
        }
      }
      var br = boss.r + 4;
      if (dist2(proj, boss) < br * br) {
        damageBoss(next, proj.dmg);
        return true;
      }
    }
    for (var j = 0; j < next.enemies.length; j++) {
      var e = next.enemies[j];
      if (e.hp <= 0) continue;
      var er = e.r + 4;
      if (dist2(proj, e) < er * er) {
        e.hp -= proj.dmg;
        if (e.hp <= 0) {
          next.score += ENEMY_TYPES[e.type].score;
          next.kills++;
          maybeDrop(next, e, rng);
        }
        return true;
      }
    }
    return false;
  }
  var deadBullets = {};
  next.bullets.forEach(function (b, bi) {
    if (hitTargets(b) && !b.pierce) deadBullets[bi] = true;
  });
  next.bullets = next.bullets.filter(function (b, bi) { return !deadBullets[bi]; });
  next.missiles = next.missiles.filter(function (m) { return !hitTargets(m); });
  next.enemies = next.enemies.filter(function (e) { return e.hp > 0; });

  // 敌机撞玩家 / 敌弹打玩家 / Boss 撞玩家
  next.enemies.forEach(function (e) {
    var rr = e.r + PLAYER_R - 4;
    if (dist2(e, player) < rr * rr) {
      e.hp = 0;
      hitPlayer(next);
    }
  });
  next.enemies = next.enemies.filter(function (e) { return e.hp > 0; });
  if (next.boss && next.boss.entered) {
    var brr = next.boss.r + PLAYER_R - 6;
    if (dist2(next.boss, player) < brr * brr) hitPlayer(next);
  }
  next.enemyBullets = next.enemyBullets.filter(function (b) {
    var rr = PLAYER_R - 2;
    if (dist2(b, player) < rr * rr) {
      hitPlayer(next);
      return false;
    }
    return true;
  });

  // 道具拾取
  next.powerups.forEach(function (p) { p.y += 120 * dt; });
  next.powerups = next.powerups.filter(function (p) {
    if (p.y > H + 20) return false;
    var rr = PLAYER_R + 10;
    if (dist2(p, player) < rr * rr) {
      applyPickup(next, p.kind);
      return false;
    }
    return true;
  });

  return next;
}

var api = {
  W: W, H: H,
  PLAYER_R: PLAYER_R,
  ENEMY_TYPES: ENEMY_TYPES,
  DROP_KINDS: DROP_KINDS,
  MAX_WEAPON_LEVEL: MAX_WEAPON_LEVEL,
  MAX_SUB_LEVEL: MAX_SUB_LEVEL,
  MAX_BOMBS: MAX_BOMBS,
  createGame: createGame,
  start: start,
  tick: tick,
  waveParams: waveParams,
  isBossWave: isBossWave,
  bossPhase: bossPhase,
  useBomb: useBomb,
  applyPickup: function (state, kind) {
    var next = cloneGame(state);
    applyPickup(next, kind);
    return next;
  }
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.ShooterLogic = api;
}
