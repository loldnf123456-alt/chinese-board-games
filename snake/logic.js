'use strict';
/*
 * 贪吃蛇（Snake）纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 棋盘 20×20。snake 为坐标数组，蛇头在 [0]。方向用队列缓冲：
 * 一帧内连按两个方向（如右行时先上后左）依次生效，
 * 不能直接掉头（与当前方向相反的输入被忽略），避免自杀式反转。
 * 吃食物 +10 分、长一节；速度随分数递增（speedForScore 给每步毫秒）。
 * 撞墙或撞自己判负；追尾巴时尾格本步会空出，合法（吃食长身时除外）。
 * 棋盘填满判胜。
 */

var SIZE = 20;
var DIRS = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 }
};
var OPPOSITE = { up: 'down', down: 'up', left: 'right', right: 'left' };

function sameCell(a, b) { return a.x === b.x && a.y === b.y; }
function inBoard(x, y) { return x >= 0 && x < SIZE && y >= 0 && y < SIZE; }

function spawnFood(snake, rng) {
  rng = rng || Math.random;
  var occupied = {};
  snake.forEach(function (c) { occupied[c.x + ',' + c.y] = true; });
  var free = [];
  for (var y = 0; y < SIZE; y++) {
    for (var x = 0; x < SIZE; x++) {
      if (!occupied[x + ',' + y]) free.push({ x: x, y: y });
    }
  }
  if (free.length === 0) return null;
  return free[Math.floor(rng() * free.length)];
}

function createGame(rng) {
  var snake = [{ x: 9, y: 10 }, { x: 8, y: 10 }, { x: 7, y: 10 }];
  return {
    snake: snake,
    dir: 'right',
    queue: [],
    food: spawnFood(snake, rng),
    score: 0,
    eaten: 0,
    status: 'ready',    // ready / playing / dead / won
    ticks: 0
  };
}

function cloneGame(state) {
  return {
    snake: state.snake.map(function (c) { return { x: c.x, y: c.y }; }),
    dir: state.dir,
    queue: state.queue.slice(),
    food: state.food ? { x: state.food.x, y: state.food.y } : null,
    score: state.score,
    eaten: state.eaten,
    status: state.status,
    ticks: state.ticks
  };
}

/*
 * 输入方向：与「队列尾（或当前方向）」相同或相反则忽略，
 * 否则入队（最多缓存 3 个），step 时每步取一个。
 */
function setDirection(state, dir) {
  var next = cloneGame(state);
  if (!DIRS[dir]) return next;
  var last = next.queue.length ? next.queue[next.queue.length - 1] : next.dir;
  if (dir === last || dir === OPPOSITE[last]) return next;
  if (next.queue.length < 3) next.queue.push(dir);
  if (next.status === 'ready') next.status = 'playing';
  return next;
}

/* 前进一步，返回新 state（不改原 state） */
function step(state, rng) {
  var next = cloneGame(state);
  if (next.status === 'dead' || next.status === 'won') return next;
  if (next.status === 'ready') next.status = 'playing';
  if (next.queue.length) next.dir = next.queue.shift();
  var d = DIRS[next.dir];
  var head = { x: next.snake[0].x + d.x, y: next.snake[0].y + d.y };
  next.ticks++;

  if (!inBoard(head.x, head.y)) {
    next.status = 'dead';
    return next;
  }
  var eating = next.food && sameCell(head, next.food);
  // 撞自己：不吃食时尾格会空出，不算撞
  var body = eating ? next.snake : next.snake.slice(0, -1);
  for (var i = 0; i < body.length; i++) {
    if (sameCell(head, body[i])) {
      next.status = 'dead';
      return next;
    }
  }
  next.snake.unshift(head);
  if (eating) {
    next.score += 10;
    next.eaten++;
    next.food = spawnFood(next.snake, rng);
    if (!next.food) next.status = 'won';
  } else {
    next.snake.pop();
  }
  return next;
}

/* 每步毫秒：180 起，每吃 5 个快一档，最快 70 */
function speedForScore(score) {
  var level = Math.floor(score / 50);
  return Math.max(70, 180 - level * 15);
}

var api = {
  SIZE: SIZE,
  DIRS: DIRS,
  createGame: createGame,
  setDirection: setDirection,
  step: step,
  spawnFood: spawnFood,
  speedForScore: speedForScore,
  inBoard: inBoard
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.SnakeLogic = api;
}
