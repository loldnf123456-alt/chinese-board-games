'use strict';
/*
 * 打飞机（vertical shooter）纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 逻辑坐标 360×540。玩家战机底部移动（键盘方向/触屏拖动由 UI 换算成
 * 速度或目标点传入），自动开火。敌机三类：
 * - scout 侦察机：直下，1 血，100 分；
 * - weaver 摇摆机：正弦横移，2 血，200 分；
 * - gunship 炮舰：慢速直下、会向玩家方向射击，5 血，500 分。
 * 波次随时间推进：刷怪间隔缩短、敌机速度与血量微增。
 * 玩家 3 条命，被敌机/敌弹命中损失 1 条并短暂无敌；
 * 敌机飞出底边不扣命（漏怪只丢分机会）。击毁有概率掉强化（双发）。
 */

var W = 360;
var H = 540;
var PLAYER_R = 14;
var PLAYER_SPEED = 300;      // px/s
var BULLET_SPEED = 520;
var FIRE_INTERVAL = 0.16;    // s
var ENEMY_TYPES = {
  scout: { hp: 1, speed: 110, r: 14, score: 100 },
  weaver: { hp: 2, speed: 90, r: 15, score: 200 },
  gunship: { hp: 5, speed: 45, r: 22, score: 500 }
};

function createGame() {
  return {
    status: 'ready',        // ready / playing / over
    time: 0,
    score: 0,
    kills: 0,
    lives: 3,
    player: { x: W / 2, y: H - 60, invincible: 0, power: 1, fireTimer: 0 },
    bullets: [],            // {x,y,vx,vy}
    enemies: [],            // {type,x,y,hp,maxHp,r,age,shootTimer,seed}
    enemyBullets: [],
    powerups: [],           // {x,y}
    spawnTimer: 0.5,
    wave: 1
  };
}

function cloneGame(state) {
  return {
    status: state.status, time: state.time, score: state.score,
    kills: state.kills, lives: state.lives,
    player: {
      x: state.player.x, y: state.player.y,
      invincible: state.player.invincible, power: state.player.power,
      fireTimer: state.player.fireTimer
    },
    bullets: state.bullets.map(function (b) { return { x: b.x, y: b.y, vx: b.vx, vy: b.vy }; }),
    enemies: state.enemies.map(function (e) {
      return { type: e.type, x: e.x, y: e.y, hp: e.hp, maxHp: e.maxHp, r: e.r, age: e.age, shootTimer: e.shootTimer, seed: e.seed };
    }),
    enemyBullets: state.enemyBullets.map(function (b) { return { x: b.x, y: b.y, vx: b.vx, vy: b.vy }; }),
    powerups: state.powerups.map(function (p) { return { x: p.x, y: p.y }; }),
    spawnTimer: state.spawnTimer,
    wave: state.wave
  };
}

function start(state) {
  var next = cloneGame(state);
  next.status = 'playing';
  return next;
}

/* 波次：每 20 秒一波，刷怪间隔 1.1s→0.35s，敌速 +4%/波 */
function waveParams(wave) {
  return {
    spawnInterval: Math.max(0.35, 1.1 - (wave - 1) * 0.09),
    speedMul: 1 + (wave - 1) * 0.04,
    gunshipChance: Math.min(0.22, 0.05 + wave * 0.015),
    weaverChance: Math.min(0.4, 0.2 + wave * 0.02)
  };
}

function spawnEnemy(state, rng) {
  var params = waveParams(state.wave);
  var roll = rng();
  var type = roll < params.gunshipChance ? 'gunship'
    : roll < params.gunshipChance + params.weaverChance ? 'weaver' : 'scout';
  var spec = ENEMY_TYPES[type];
  var hpBonus = state.wave >= 6 && type !== 'scout' ? 1 : 0;
  state.enemies.push({
    type: type,
    x: 30 + rng() * (W - 60),
    y: -30,
    hp: spec.hp + hpBonus,
    maxHp: spec.hp + hpBonus,
    r: spec.r,
    age: 0,
    shootTimer: 1 + rng(),
    seed: rng() * Math.PI * 2
  });
}

function dist2(a, b) {
  var dx = a.x - b.x, dy = a.y - b.y;
  return dx * dx + dy * dy;
}

function hitPlayer(state) {
  if (state.player.invincible > 0) return;
  state.lives--;
  state.player.power = 1;
  state.player.invincible = 2;
  if (state.lives <= 0) state.status = 'over';
}

/*
 * 推进 dt 秒。input: {dx,dy} 方向（-1..1）或 {targetX,targetY} 触屏目标点。
 * 返回新 state（不改原 state）。
 */
function tick(state, dt, input, rng) {
  rng = rng || Math.random;
  input = input || {};
  var next = cloneGame(state);
  if (next.status !== 'playing') return next;
  next.time += dt;
  next.wave = 1 + Math.floor(next.time / 20);
  var params = waveParams(next.wave);
  var player = next.player;

  // 玩家移动
  if (input.targetX !== undefined) {
    var tx = input.targetX, ty = input.targetY;
    var dx = tx - player.x, dy = ty - player.y;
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

  // 开火
  player.fireTimer -= dt;
  if (player.fireTimer <= 0) {
    player.fireTimer = FIRE_INTERVAL;
    if (player.power >= 2) {
      next.bullets.push({ x: player.x - 8, y: player.y - 14, vx: -30, vy: -BULLET_SPEED });
      next.bullets.push({ x: player.x + 8, y: player.y - 14, vx: 30, vy: -BULLET_SPEED });
    } else {
      next.bullets.push({ x: player.x, y: player.y - 16, vx: 0, vy: -BULLET_SPEED });
    }
  }

  // 刷怪
  next.spawnTimer -= dt;
  if (next.spawnTimer <= 0) {
    next.spawnTimer = params.spawnInterval * (0.75 + rng() * 0.5);
    spawnEnemy(next, rng);
  }

  // 子弹移动
  next.bullets.forEach(function (b) { b.x += b.vx * dt; b.y += b.vy * dt; });
  next.bullets = next.bullets.filter(function (b) { return b.y > -20 && b.x > -20 && b.x < W + 20; });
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

  // 子弹打敌机
  var deadBullets = {};
  next.bullets.forEach(function (b, bi) {
    for (var i = 0; i < next.enemies.length; i++) {
      var e = next.enemies[i];
      if (e.hp <= 0) continue;
      var rr = e.r + 4;
      if (dist2(b, e) < rr * rr) {
        e.hp--;
        deadBullets[bi] = true;
        if (e.hp <= 0) {
          next.score += ENEMY_TYPES[e.type].score;
          next.kills++;
          if (rng() < 0.12) next.powerups.push({ x: e.x, y: e.y });
        }
        break;
      }
    }
  });
  next.bullets = next.bullets.filter(function (b, bi) { return !deadBullets[bi]; });
  next.enemies = next.enemies.filter(function (e) { return e.hp > 0; });

  // 敌机撞玩家 / 敌弹打玩家
  next.enemies.forEach(function (e) {
    var rr = e.r + PLAYER_R - 4;
    if (dist2(e, player) < rr * rr) {
      e.hp = 0;
      hitPlayer(next);
    }
  });
  next.enemies = next.enemies.filter(function (e) { return e.hp > 0; });
  next.enemyBullets = next.enemyBullets.filter(function (b) {
    var rr = PLAYER_R - 2;
    if (dist2(b, player) < rr * rr) {
      hitPlayer(next);
      return false;
    }
    return true;
  });

  // 强化道具
  next.powerups.forEach(function (p) { p.y += 120 * dt; });
  next.powerups = next.powerups.filter(function (p) {
    if (p.y > H + 20) return false;
    var rr = PLAYER_R + 10;
    if (dist2(p, player) < rr * rr) {
      player.power = 2;
      next.score += 50;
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
  createGame: createGame,
  start: start,
  tick: tick,
  waveParams: waveParams
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.ShooterLogic = api;
}
