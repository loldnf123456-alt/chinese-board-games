'use strict';
/* 五子棋 logic.js 单元测试：node test.js */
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
/* 直接摆子构造局面：stones = [[x,y,color],...]，turn 指定行棋方 */
function makeState(stones, turn) {
  const s = L.createInitialState();
  stones.forEach(([x, y, c]) => { s.board[L.idx(x, y)] = c; });
  s.moveCount = stones.length;
  s.turn = turn || L.BLACK;
  return s;
}
const B = L.BLACK, W = L.WHITE;

/* ---- 棋盘与初始局面 ---- */
eq(L.SIZE, 15, '棋盘 15×15');
const init = L.createInitialState();
eq(init.board.length, 225, '棋盘 225 点');
ok(init.board.every(v => v === L.EMPTY), '初始全空');
eq(init.turn, B, '黑先行');
eq(init.winner, null, '初始无胜负');
ok(L.inBoard(0, 0) && L.inBoard(14, 14), '角点在盘内');
ok(!L.inBoard(-1, 0) && !L.inBoard(15, 0) && !L.inBoard(0, 15), '盘外判定');
eq(L.opponent(B), W, '对手色互换');

/* ---- 合法性 ---- */
ok(L.isLegalMove(init, 7, 7), '空点可落');
ok(!L.isLegalMove(init, -1, 7), '盘外不可落');
ok(!L.isLegalMove(init, 15, 7), '盘外不可落（右）');
const after1 = L.applyMove(init, 7, 7);
eq(after1.board[L.idx(7, 7)], B, '黑子落下');
eq(after1.turn, W, '轮到白');
eq(after1.moveCount, 1, '步数 +1');
eq(init.board[L.idx(7, 7)], L.EMPTY, 'applyMove 不改原局面');
ok(!L.isLegalMove(after1, 7, 7), '已占点不可落');
eq(L.applyMove(after1, 7, 7), null, '非法落子返回 null');
eq(L.applyMove(init, 99, 99), null, '盘外落子返回 null');

/* ---- 胜负判定：四方向 ---- */
function winTest(stones, move, name) {
  const s = makeState(stones, B);
  const next = L.applyMove(s, move[0], move[1]);
  eq(next.winner, B, name + '：判黑胜');
  ok(next.winLine && next.winLine.length >= 5, name + '：给出获胜连线');
  ok(!L.isLegalMove(next, 0, 0), name + '：终局后不可再落');
}
winTest([[3,7,B],[4,7,B],[5,7,B],[6,7,B]], [7,7], '横连五');
winTest([[7,3,B],[7,4,B],[7,5,B],[7,6,B]], [7,7], '竖连五');
winTest([[3,3,B],[4,4,B],[5,5,B],[6,6,B]], [7,7], '斜连五');
winTest([[3,11,B],[4,10,B],[5,9,B],[6,8,B]], [7,7], '反斜连五');
winTest([[0,0,B],[1,0,B],[2,0,B],[3,0,B]], [4,0], '贴边连五');
winTest([[3,7,B],[4,7,B],[6,7,B],[7,7,B]], [5,7], '中间补子连五');
winTest([[2,7,B],[3,7,B],[4,7,B],[5,7,B],[7,7,B]], [6,7], '长连六子也胜');

/* 四子不胜、被堵不胜 */
{
  const s = makeState([[3,7,B],[4,7,B],[5,7,B]], B);
  eq(L.applyMove(s, 6, 7).winner, null, '四连不判胜');
  const s2 = makeState([[3,7,B],[4,7,B],[5,7,B],[6,7,W]], B);
  eq(L.applyMove(s2, 2, 7).winner, null, '被堵的四连不判胜');
  const s3 = makeState([[3,7,B],[4,7,B],[5,7,B],[7,7,B]], B);
  eq(L.applyMove(s3, 6, 7).winner, B, '跳一补齐连五判胜');
}

/* ---- 和棋：满盘无连五 ---- */
{
  const s = L.createInitialState();
  // (x+2y)%4<2 的图案任一方向连子不超过 2
  for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) {
    s.board[L.idx(x, y)] = ((x + 2 * y) % 4 < 2) ? B : W;
  }
  let anyFive = false;
  for (let y = 0; y < 15 && !anyFive; y++) for (let x = 0; x < 15; x++) {
    if (L.winningLineAt(s.board, x, y)) { anyFive = true; break; }
  }
  ok(!anyFive, '和棋图案确实无连五');
  s.board[L.idx(0, 0)] = L.EMPTY;
  s.moveCount = 224;
  s.turn = B;
  eq(L.applyMove(s, 0, 0).winner, 'draw', '下满无连五判和');
}

/* ---- AI 战术 ---- */
{
  // 空盘下天元
  const m = L.chooseAiMove(L.createInitialState(), B);
  eq(m.x + ',' + m.y, '7,7', 'AI 空盘下天元');
}
{
  // 自己四连必成五（两端都空，任一端均可）
  const s = makeState([[3,7,W],[4,7,W],[5,7,W],[6,7,W],[7,8,B]], W);
  const m = L.chooseAiMove(s, W);
  ok((m.x === 2 && m.y === 7) || (m.x === 7 && m.y === 7), 'AI 四连必成五（实际 ' + m.x + ',' + m.y + '）');
  eq(L.applyMove(s, m.x, m.y).winner, W, 'AI 成五后判胜');
}
{
  // 对手冲四（一端被堵）必堵另一端
  const s = makeState([[3,7,B],[4,7,B],[5,7,B],[6,7,B],[2,7,W]], W);
  const m = L.chooseAiMove(s, W);
  eq(m.x + ',' + m.y, '7,7', 'AI 必堵对手冲四');
}
{
  // 对手活三必堵一端（不堵下步成活四）
  const s = makeState([[5,7,B],[6,7,B],[7,7,B],[0,0,W]], W);
  const m = L.chooseAiMove(s, W);
  ok(m.y === 7 && (m.x === 4 || m.x === 8), 'AI 堵对手活三（实际 ' + m.x + ',' + m.y + '）');
}
{
  // 自己能赢时优先赢而不是堵
  const s = makeState(
    [[3,3,W],[4,3,W],[5,3,W],[6,3,W],[3,10,B],[4,10,B],[5,10,B],[6,10,B],[2,10,W]], W);
  const m = L.chooseAiMove(s, W);
  eq(L.applyMove(s, m.x, m.y).winner, W, 'AI 优先自己成五');
}
{
  // 棋型分单调性：活四 > 冲四 > 活三 > 眠三
  const open4 = makeState([[4,7,B],[5,7,B],[6,7,B]], B);
  const sOpen4 = L.evaluatePoint(open4.board, 7, 7, B);       // 落后成活四
  const blocked = makeState([[4,7,B],[5,7,B],[6,7,B],[8,7,W]], B);
  const sChong4 = L.evaluatePoint(blocked.board, 7, 7, B);    // 落后成冲四
  const open3base = makeState([[5,7,B],[6,7,B]], B);
  const sOpen3 = L.evaluatePoint(open3base.board, 7, 7, B);    // 落后成活三
  ok(sOpen4 > sChong4, '活四分 > 冲四分');
  ok(sChong4 > sOpen3, '冲四分 > 活三分');
}

/* ---- AI 自对弈：全程合法、必有结果 ---- */
for (let seed = 1; seed <= 3; seed++) {
  let s = L.createInitialState();
  // 黑方先随机落几手打破对称，再双方 AI 对弈
  const rng = seeded(seed * 7919);
  let legal = true;
  while (!s.winner) {
    let m;
    if (s.moveCount < 4 && s.turn === B) {
      do { m = { x: 5 + Math.floor(rng() * 5), y: 5 + Math.floor(rng() * 5) }; }
      while (!L.isLegalMove(s, m.x, m.y));
    } else {
      m = L.chooseAiMove(s, s.turn);
    }
    if (!m || !L.isLegalMove(s, m.x, m.y)) { legal = false; break; }
    s = L.applyMove(s, m.x, m.y);
  }
  ok(legal, '自对弈 seed=' + seed + ' 每步合法');
  ok(s.winner === B || s.winner === W || s.winner === 'draw',
     '自对弈 seed=' + seed + ' 有结果（' + s.moveCount + ' 手）');
  if (s.winner === B || s.winner === W) {
    ok(s.winLine.length >= 5, '自对弈 seed=' + seed + ' 获胜连线 ≥5');
  }
}

/* ---- AI 对随机玩家：不下非法棋 ---- */
{
  const rng = seeded(424242);
  let s = L.createInitialState();
  let legal = true;
  while (!s.winner) {
    let m;
    if (s.turn === B) {
      const empties = [];
      s.board.forEach((v, i) => { if (v === L.EMPTY) empties.push(i); });
      const i = empties[Math.floor(rng() * empties.length)];
      m = { x: i % 15, y: Math.floor(i / 15) };
    } else {
      m = L.chooseAiMove(s, W);
    }
    if (!m || !L.isLegalMove(s, m.x, m.y)) { legal = false; break; }
    s = L.applyMove(s, m.x, m.y);
  }
  ok(legal, 'AI 对随机玩家全程合法');
  eq(s.winner, W, 'AI 能赢下随机落子的玩家');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
