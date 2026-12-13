'use strict';
/*
 * 打仓鼠（Whack-a-Mole）纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 3×3 共 9 个洞。地鼠随机冒头，停留时间到自动缩回；
 * 打中普通地鼠 +10 分，金地鼠（约 12% 概率）+30 分，
 * 打空扣 2 分（不低于 0）并断连击。连击每满 10 次额外 +20。
 * 难度随时间递增：冒头间隔与停留时间逐渐缩短。
 * 默认一局 60 秒。tick(dtMs) 推进状态，whack(hole) 处理敲击。
 */

var HOLES = 9;
var DEFAULT_DURATION = 60000;

function createGame(options) {
  options = options || {};
  return {
    status: 'ready',          // ready / playing / over
    duration: options.duration || DEFAULT_DURATION,
    elapsed: 0,
    score: 0,
    hits: 0,
    misses: 0,
    combo: 0,
    bestCombo: 0,
    moles: {},                // hole -> {golden, age, upTime}
    spawnTimer: 0
  };
}

function cloneGame(state) {
  var moles = {};
  Object.keys(state.moles).forEach(function (h) {
    moles[h] = { golden: state.moles[h].golden, age: state.moles[h].age, upTime: state.moles[h].upTime };
  });
  return {
    status: state.status, duration: state.duration, elapsed: state.elapsed,
    score: state.score, hits: state.hits, misses: state.misses,
    combo: state.combo, bestCombo: state.bestCombo,
    moles: moles, spawnTimer: state.spawnTimer
  };
}

/* 难度曲线：progress 0→1，冒头间隔 850→380ms，停留 1100→550ms */
function difficulty(elapsed, duration) {
  var p = Math.min(1, elapsed / duration);
  return {
    spawnInterval: Math.round(850 - 470 * p),
    upTime: Math.round(1100 - 550 * p),
    maxMoles: p < 0.33 ? 2 : p < 0.66 ? 3 : 4
  };
}

function start(state) {
  var next = cloneGame(state);
  next.status = 'playing';
  next.elapsed = 0;
  next.spawnTimer = 0;
  return next;
}

function tick(state, dtMs, rng) {
  rng = rng || Math.random;
  var next = cloneGame(state);
  if (next.status !== 'playing') return next;
  next.elapsed += dtMs;
  if (next.elapsed >= next.duration) {
    next.elapsed = next.duration;
    next.status = 'over';
    next.moles = {};
    return next;
  }
  var diff = difficulty(next.elapsed, next.duration);
  // 地鼠老化、缩回
  Object.keys(next.moles).forEach(function (h) {
    next.moles[h].age += dtMs;
    if (next.moles[h].age >= next.moles[h].upTime) delete next.moles[h];
  });
  // 冒头
  next.spawnTimer -= dtMs;
  if (next.spawnTimer <= 0) {
    next.spawnTimer = diff.spawnInterval * (0.7 + rng() * 0.6);
    if (Object.keys(next.moles).length < diff.maxMoles) {
      var free = [];
      for (var i = 0; i < HOLES; i++) if (!next.moles[i]) free.push(i);
      if (free.length) {
        var hole = free[Math.floor(rng() * free.length)];
        next.moles[hole] = {
          golden: rng() < 0.12,
          age: 0,
          upTime: diff.upTime * (0.85 + rng() * 0.3)
        };
      }
    }
  }
  return next;
}

/* 敲击洞 hole，返回 {state, result:'hit'|'golden'|'miss'|null, gained} */
function whack(state, hole) {
  var next = cloneGame(state);
  if (next.status !== 'playing' || hole < 0 || hole >= HOLES) {
    return { state: next, result: null, gained: 0 };
  }
  var mole = next.moles[hole];
  if (mole) {
    delete next.moles[hole];
    next.hits++;
    next.combo++;
    next.bestCombo = Math.max(next.bestCombo, next.combo);
    var gained = mole.golden ? 30 : 10;
    if (next.combo % 10 === 0) gained += 20;
    next.score += gained;
    return { state: next, result: mole.golden ? 'golden' : 'hit', gained: gained };
  }
  next.misses++;
  next.combo = 0;
  next.score = Math.max(0, next.score - 2);
  return { state: next, result: 'miss', gained: -2 };
}

function timeLeft(state) {
  return Math.max(0, state.duration - state.elapsed);
}

var api = {
  HOLES: HOLES,
  DEFAULT_DURATION: DEFAULT_DURATION,
  createGame: createGame,
  start: start,
  tick: tick,
  whack: whack,
  difficulty: difficulty,
  timeLeft: timeLeft
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.WhackLogic = api;
}
