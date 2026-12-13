'use strict';
/* 贪吃蛇 logic.js 单元测试：node test.js */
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
function makeState(snake, dir, food) {
  return {
    snake: snake.map(([x, y]) => ({ x, y })),
    dir: dir || 'right',
    queue: [],
    food: food ? { x: food[0], y: food[1] } : { x: 0, y: 0 },
    score: 0, eaten: 0, status: 'playing', ticks: 0
  };
}
function head(s) { return s.snake[0].x + ',' + s.snake[0].y; }

/* ---- 初始局面 ---- */
{
  const s = L.createGame(seeded(1));
  eq(s.snake.length, 3, '初始长度 3');
  eq(s.dir, 'right', '初始向右');
  eq(s.score, 0, '初始 0 分');
  eq(s.status, 'ready', '初始 ready');
  ok(s.food && !s.snake.some(c => c.x === s.food.x && c.y === s.food.y), '食物不在蛇身上');
  ok(L.inBoard(s.food.x, s.food.y), '食物在盘内');
  // 身体连续
  let contiguous = true;
  for (let i = 1; i < s.snake.length; i++) {
    const d = Math.abs(s.snake[i].x - s.snake[i - 1].x) + Math.abs(s.snake[i].y - s.snake[i - 1].y);
    if (d !== 1) contiguous = false;
  }
  ok(contiguous, '蛇身连续');
}

/* ---- 移动与转向 ---- */
{
  let s = makeState([[9, 10], [8, 10], [7, 10]], 'right', [0, 0]);
  s = L.step(s);
  eq(head(s), '10,10', '向右前进一步');
  eq(s.snake.length, 3, '不吃食长度不变');
  eq(s.snake[2].x + ',' + s.snake[2].y, '8,10', '尾巴跟上');

  s = L.setDirection(s, 'up');
  s = L.step(s);
  eq(head(s), '10,9', '转向向上');

  // 直接掉头被忽略
  let s2 = makeState([[9, 10], [8, 10], [7, 10]], 'right', [0, 0]);
  s2 = L.setDirection(s2, 'left');
  eq(s2.queue.length, 0, '掉头输入被忽略');
  s2 = L.step(s2);
  eq(head(s2), '10,10', '忽略掉头后继续向右');

  // 同方向输入忽略
  eq(L.setDirection(s2, 'right').queue.length, 0, '同方向输入被忽略');
  // 非法方向忽略
  eq(L.setDirection(s2, 'north').queue.length, 0, '非法方向被忽略');

  // 一帧内连按上、左：依次生效，不会瞬间掉头自杀
  let s3 = makeState([[9, 10], [8, 10], [7, 10]], 'right', [0, 0]);
  s3 = L.setDirection(s3, 'up');
  s3 = L.setDirection(s3, 'left');
  eq(s3.queue.join(','), 'up,left', '双输入入队');
  s3 = L.step(s3);
  eq(head(s3), '9,9', '第一步向上');
  s3 = L.step(s3);
  eq(head(s3), '8,9', '第二步向左');
  eq(s3.status, 'playing', '双转弯不自杀');

  // 队列里也不能掉头：上之后按下被忽略
  let s4 = makeState([[9, 10], [8, 10], [7, 10]], 'right', [0, 0]);
  s4 = L.setDirection(s4, 'up');
  s4 = L.setDirection(s4, 'down');
  eq(s4.queue.join(','), 'up', '队列尾的反方向被忽略');
}

/* ---- 吃食 ---- */
{
  let s = makeState([[9, 10], [8, 10], [7, 10]], 'right', [10, 10]);
  s = L.step(s, seeded(2));
  eq(s.snake.length, 4, '吃食长一节');
  eq(s.score, 10, '吃食 +10 分');
  eq(s.eaten, 1, 'eaten 计数');
  ok(s.food && !s.snake.some(c => c.x === s.food.x && c.y === s.food.y), '新食物不在蛇身上');
  eq(head(s), '10,10', '蛇头到达食物格');
}
{
  // 食物生成永不落在蛇身上
  const rng = seeded(777);
  let allOk = true;
  for (let i = 0; i < 200; i++) {
    const snake = [];
    for (let j = 0; j < 100; j++) snake.push({ x: j % 20, y: Math.floor(j / 20) });
    const f = L.spawnFood(snake, rng);
    if (!f || snake.some(c => c.x === f.x && c.y === f.y)) allOk = false;
    if (f && f.y < 5) allOk = false;
  }
  ok(allOk, 'spawnFood 200 次均避开蛇身');
  // 满盘无处生成
  const full = [];
  for (let y = 0; y < 20; y++) for (let x = 0; x < 20; x++) full.push({ x, y });
  eq(L.spawnFood(full, rng), null, '满盘 spawnFood 返回 null');
}

/* ---- 死亡判定 ---- */
{
  // 四面撞墙
  eq(L.step(makeState([[19, 10], [18, 10], [17, 10]], 'right')).status, 'dead', '撞右墙死');
  eq(L.step(makeState([[0, 10], [1, 10], [2, 10]], 'left')).status, 'dead', '撞左墙死');
  eq(L.step(makeState([[10, 0], [10, 1], [10, 2]], 'up')).status, 'dead', '撞上墙死');
  eq(L.step(makeState([[10, 19], [10, 18], [10, 17]], 'down')).status, 'dead', '撞下墙死');

  // 撞自己（盘成一圈往里钻）
  const coil = makeState(
    [[5, 5], [5, 6], [6, 6], [6, 5], [6, 4], [5, 4], [4, 4]], 'right', [0, 0]);
  eq(L.step(coil).status, 'dead', '撞自己身体死');

  // 追尾巴合法：头进入本步空出的尾格
  const chase = makeState([[5, 5], [5, 6], [6, 6], [6, 5]], 'right', [0, 0]);
  const after = L.step(chase);
  eq(after.status, 'playing', '进入空出的尾格不死');
  eq(head(after), '6,5', '追尾成功');

  // 吃食时尾格不空出：食物在尾格位置则撞死（构造局面）
  const eatTail = makeState([[5, 5], [5, 6], [6, 6], [6, 5]], 'right', [6, 5]);
  eq(L.step(eatTail).status, 'dead', '吃食长身时撞尾判死');

  // 死后 step 无效
  const dead = L.step(makeState([[19, 10], [18, 10], [17, 10]], 'right'));
  eq(L.step(dead).ticks, dead.ticks, '死后不再前进');
}

/* ---- 速度 ---- */
eq(L.speedForScore(0), 180, '初始速度 180ms');
ok(L.speedForScore(50) < L.speedForScore(0), '50 分加速');
ok(L.speedForScore(200) < L.speedForScore(100), '分数越高越快');
eq(L.speedForScore(100000), 70, '速度下限 70ms');

/* ---- 不变性 ---- */
{
  const s = makeState([[9, 10], [8, 10], [7, 10]], 'right', [10, 10]);
  L.step(s, seeded(1));
  eq(s.snake.length, 3, 'step 不改原 state');
  eq(s.score, 0, 'step 不改原分数');
}

/* ---- 随机游走自洽 ---- */
for (let seed = 1; seed <= 5; seed++) {
  const rng = seeded(seed * 99991);
  let s = L.createGame(rng);
  let consistent = true;
  const dirs = ['up', 'down', 'left', 'right'];
  for (let t = 0; t < 3000 && s.status !== 'dead' && s.status !== 'won'; t++) {
    if (rng() < 0.3) s = L.setDirection(s, dirs[Math.floor(rng() * 4)]);
    s = L.step(s, rng);
    if (s.status === 'playing') {
      const seen = new Set(s.snake.map(c => c.x + ',' + c.y));
      if (seen.size !== s.snake.length) consistent = false;
      if (s.snake.length !== 3 + s.eaten) consistent = false;
      if (s.score !== s.eaten * 10) consistent = false;
      if (s.food && seen.has(s.food.x + ',' + s.food.y)) consistent = false;
    }
  }
  ok(consistent, '随机游走 seed=' + seed + ' 状态自洽（长度/分数/食物）');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
