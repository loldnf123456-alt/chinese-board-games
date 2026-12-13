'use strict';
/* 中国跳棋 logic.js 单元测试：node test.js */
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
function makeState(player, ai, turn) {
  return { pieces: { player: player.slice(), ai: ai.slice() }, turn: turn || 'player', winner: null, moveCount: 0 };
}
function dests(moves) { return moves.map(m => m.to).sort(); }

/* ---- 棋盘形状 ---- */
eq(L.BOARD_CELLS.length, 121, '棋盘格点总数 = 121');
eq(new Set(L.BOARD_CELLS.map(c => c.key)).size, 121, '格点无重复');
ok(L.BOARD_CELLS.every(c => c.a + c.b + c.c === 0), '所有格点满足 a+b+c=0');
const rowCounts = {};
L.BOARD_CELLS.forEach(c => { rowCounts[c.c] = (rowCounts[c.c] || 0) + 1; });
eq([8, 7, 6, 5, 4, 3, 2, 1, 0, -1, -2, -3, -4, -5, -6, -7, -8].map(c => rowCounts[c]).join(','),
   '1,2,3,4,13,12,11,10,9,10,11,12,13,4,3,2,1', '17 行格点数符合标准六角星棋盘');
eq(L.PLAYER_CAMP.length, 10, '玩家营地 10 格');
eq(L.AI_CAMP.length, 10, '电脑营地 10 格');
ok(L.PLAYER_CAMP.every(k => L.campOf(k) === 'player'), '玩家营地判定正确');
ok(L.AI_CAMP.every(k => L.campOf(k) === 'ai'), '电脑营地判定正确');
ok(!L.PLAYER_CAMP.some(k => L.AI_CAMP.includes(k)), '双方营地不重叠');
ok(L.PLAYER_CAMP.every(k => L.cellToXY(k).y > 0), '玩家营地在棋盘下方');
ok(L.AI_CAMP.every(k => L.cellToXY(k).y < 0), '电脑营地在棋盘上方');

/* ---- 初始局面 ---- */
const init = L.createInitialState();
eq(init.pieces.player.length, 10, '玩家初始 10 子');
eq(init.pieces.ai.length, 10, '电脑初始 10 子');
eq(init.pieces.player.slice().sort().join('|'), L.PLAYER_CAMP.slice().sort().join('|'), '玩家初始子全在自家营地');
eq(init.pieces.ai.slice().sort().join('|'), L.AI_CAMP.slice().sort().join('|'), '电脑初始子全在自家营地');
eq(init.turn, 'player', '玩家先行');
eq(L.checkWinner(init), null, '初始局面无人获胜');
const initMoves = L.getAllMoves(init, 'player');
eq(initMoves.length, 14, '初始局面玩家有 14 种走法');
ok(initMoves.every(m => L.isLegalMove(init, m)), '初始走法全部合法');
ok(initMoves.some(m => m.type === 'jump'), '初始局面可以借自家子跳跃');

/* ---- 相邻移动 ---- */
{
  const s = makeState(['0,0,0'], []);
  const moves = L.getMovesForPiece(s, 'player', '0,0,0');
  eq(moves.length, 6, '空棋盘中央一子有 6 个相邻落点');
  ok(moves.every(m => m.type === 'step'), '无借力子时只有步行');
  eq(dests(moves).join('|'),
     ['-1,0,1', '-1,1,0', '0,-1,1', '0,1,-1', '1,-1,0', '1,0,-1'].sort().join('|'),
     '六个相邻方向正确');
}
{
  // 尖端子：相邻格大多在棋盘外
  const s = makeState(['4,4,-8'], []);
  const moves = L.getMovesForPiece(s, 'player', '4,4,-8');
  eq(dests(moves).join('|'), ['3,4,-7', '4,3,-7'].sort().join('|'), '营地尖端只能走向棋盘内的 2 格');
  ok(moves.every(m => L.isOnBoard(m.to)), '步行落点不超出棋盘');
}
{
  // 相邻格被占：不能步行进入
  const s = makeState(['0,0,0'], ['1,0,-1']);
  const moves = L.getMovesForPiece(s, 'player', '0,0,0');
  ok(!dests(moves).includes('1,0,-1'), '不能步行进入被占格');
}

/* ---- 单跳 ---- */
{
  const s = makeState(['0,0,0'], ['1,0,-1']);
  const moves = L.getMovesForPiece(s, 'player', '0,0,0');
  const jump = moves.find(m => m.to === '2,0,-2');
  ok(!!jump && jump.type === 'jump' && jump.jumps === 1, '跳过相邻棋子落入其后空格合法');
  ok(jump && jump.path.join('|') === '2,0,-2', '单跳路径正确');
}
{
  // 落点被占：不能跳
  const s = makeState(['0,0,0', '2,0,-2'], ['1,0,-1']);
  const moves = L.getMovesForPiece(s, 'player', '0,0,0');
  ok(!dests(moves).includes('2,0,-2'), '不能跳入被占格');
}
{
  // 中间无子：不能跳
  const s = makeState(['0,0,0'], []);
  const moves = L.getMovesForPiece(s, 'player', '0,0,0');
  ok(!dests(moves).includes('2,0,-2'), '中间无棋子不能跳跃');
}
{
  // 跳出棋盘：3,0,-3 跳过 4,0,-4 的落点 5,0,-5 不在棋盘上（六角星的凹口）
  const s = makeState(['3,0,-3'], ['4,0,-4']);
  ok(L.isOnBoard('3,0,-3') && L.isOnBoard('4,0,-4') && !L.isOnBoard('5,0,-5'), '跳出棋盘用例坐标成立');
  const moves = L.getMovesForPiece(s, 'player', '3,0,-3');
  ok(!dests(moves).includes('5,0,-5'), '不能跳出棋盘');
  ok(moves.every(m => L.isOnBoard(m.to)), '所有落点都在棋盘内');
}

/* ---- 连跳 ---- */
{
  // 直线连跳 + 转向连跳：
  // 0,0,0 --跳过1,0,-1--> 2,0,-2 --跳过3,0,-3--> 4,0,-4
  //                       \--跳过2,-1,-1--> 2,-2,0
  const s = makeState(['0,0,0'], ['1,0,-1', '3,0,-3', '2,-1,-1']);
  const moves = L.getMovesForPiece(s, 'player', '0,0,0');
  const jumps = moves.filter(m => m.type === 'jump');
  eq(dests(jumps).join('|'), ['2,-2,0', '2,0,-2', '4,0,-4'].sort().join('|'),
     '连跳可达落点集合正确（含转向）');
  const far = jumps.find(m => m.to === '4,0,-4');
  ok(far.jumps === 2 && far.path.join('|') === '2,0,-2|4,0,-4', '两连跳路径与跳数正确');
  const turn = jumps.find(m => m.to === '2,-2,0');
  ok(turn.jumps === 2 && turn.path.join('|') === '2,0,-2|2,-2,0', '连跳中途可改变方向');
  ok(!dests(moves).includes('0,0,0'), '连跳不能跳回出发点');
  // 步行与跳跃不可混用：跳跃落点之外的两格外位置不可达
  ok(!dests(moves).includes('3,0,-3'), '不能落在借力棋子上');
}
{
  // 连跳中途停下后继续跳（界面「结束回合/继续连跳」所用接口）
  const s0 = makeState(['0,0,0'], ['1,0,-1', '3,0,-3']);
  const s1 = L.applyPartialMove(s0, 'player', '0,0,0', '2,0,-2');
  eq(s1.pieces.player[0], '2,0,-2', '连跳第一段落子正确');
  eq(s1.turn, 'player', '连跳中途不换边');
  const cont = L.getJumpContinuations(s1, 'player', '2,0,-2', ['0,0,0', '2,0,-2']);
  eq(dests(cont).join('|'), '4,0,-4', '中途停下后可继续连跳到 4,0,-4');
  ok(!dests(cont).includes('0,0,0'), '续跳不能跳回已落过的格点');
}

/* ---- applyMove / 非法走法 ---- */
{
  const s = L.createInitialState();
  const m = L.getAllMoves(s, 'player')[0];
  const next = L.applyMove(s, m);
  eq(next.turn, 'ai', '走完一步换电脑行棋');
  eq(next.moveCount, 1, '步数计数正确');
  ok(s.pieces.player.includes(m.from), 'applyMove 不修改原状态');
  ok(next.pieces.player.includes(m.to) && !next.pieces.player.includes(m.from), '棋子已移动到落点');
  let threw = false;
  try {
    L.applyMove(s, { side: 'player', from: '4,4,-8', to: '0,0,0', path: ['0,0,0'], type: 'step', jumps: 0 });
  } catch (e) { threw = true; }
  ok(threw, '非法走法（瞬移）被拒绝');
  ok(!L.isLegalMove(s, { side: 'player', from: '4,4,-8', to: '4,3,-7' }), '不能走到被自家子占用的格');
}

/* ---- 胜利判定 ---- */
{
  const s = makeState(L.AI_CAMP, L.PLAYER_CAMP.slice(0, 9).concat(['0,0,0']));
  ok(L.isWin(s, 'player'), '10 子全进对方营地判胜（玩家）');
  eq(L.checkWinner(s), 'player', 'checkWinner 返回玩家');
  eq(L.countInTarget(s, 'player'), 10, '进营计数 = 10');
}
{
  const s = makeState(L.AI_CAMP.slice(0, 9).concat(['0,0,0']), L.PLAYER_CAMP);
  ok(!L.isWin(s, 'player'), '9 子进营不算胜');
  ok(L.isWin(s, 'ai'), '10 子全进对方营地判胜（电脑）');
  eq(L.checkWinner(s), 'ai', 'checkWinner 返回电脑');
}
{
  // 最后一子跳入营地即胜：9 子已在营地（缺 -1,-4,5），
  // 最后一子在 -1,-2,3，借力 -1,-3,4 跳入 -1,-4,5
  const s2 = makeState(
    L.AI_CAMP.filter(k => k !== '-1,-4,5').concat(['-1,-2,3']),
    ['-1,-3,4', '4,4,-8']);
  ok(L.isOnBoard('-1,-2,3') && L.isOnBoard('-1,-3,4'), '进营用例坐标在棋盘内');
  const mv = L.getMovesForPiece(s2, 'player', '-1,-2,3').find(m => m.to === '-1,-4,5');
  ok(!!mv, '最后一子可跳入目标营地空格');
  const end = L.applyMove(s2, mv);
  eq(end.winner, 'player', '最后一子进营后立即判胜');
}

/* ---- AI 基本行为 ---- */
{
  const s = L.createInitialState();
  const t0 = Date.now();
  const m = L.chooseAiMove(s, 'ai', { rng: seeded(42) });
  const ms = Date.now() - t0;
  ok(!!m && L.isLegalMove(s, m), 'AI 首步合法');
  ok(ms < 1000, 'AI 单步 < 1 秒（实测 ' + ms + 'ms）');
  const after = L.applyMove(makeState(s.pieces.player, s.pieces.ai, 'ai'), m);
  ok(L.sumDistanceToTarget(after, 'ai') <= L.sumDistanceToTarget(s, 'ai'),
     'AI 首步不使总距离变差');
  ok(L.evaluate(after, 'ai') > -Infinity, 'evaluate 返回有限值');
}

/* ---- AI 自对弈：至少 40 步合法且总体推进，并能下完整局 ---- */
{
  const rng = seeded(20261212);
  let s = L.createInitialState();
  const history = [];
  const dist0 = L.sumDistanceToTarget(s, 'ai');
  let allLegal = true;
  let distAfter40 = null;
  let maxStepMs = 0;
  while (!s.winner && s.moveCount < 400) {
    const t0 = Date.now();
    const m = L.chooseAiMove(s, s.turn, { rng, history: history.slice(-40) });
    maxStepMs = Math.max(maxStepMs, Date.now() - t0);
    if (!m || !L.isLegalMove(s, m)) { allLegal = false; break; }
    history.push(L.boardHash(s));
    s = L.applyMove(s, m);
    if (s.moveCount === 40) distAfter40 = L.sumDistanceToTarget(s, 'ai');
  }
  ok(allLegal, 'AI 自对弈每步合法');
  ok(s.moveCount >= 40, 'AI 自对弈至少进行 40 步（实际 ' + s.moveCount + ' 步）');
  ok(distAfter40 !== null && distAfter40 < dist0,
     '40 步后 AI 平均距离减小（' + dist0 + ' -> ' + distAfter40 + '）');
  ok(!!s.winner, 'AI 自对弈在 400 步内分出胜负（胜者 ' + s.winner + '，共 ' + s.moveCount + ' 步）');
  ok(maxStepMs < 1000, '自对弈中 AI 单步最慢 ' + maxStepMs + 'ms < 1 秒');
  eq(L.countInTarget(s, s.winner), 10, '胜者 10 子全部进入对方营地');
}

/* ---- 随机合法步（玩家）对 AI：至少 40 步无报错、AI 持续推进 ---- */
{
  const rng = seeded(777);
  let s = L.createInitialState();
  const history = [];
  const dist0 = L.sumDistanceToTarget(s, 'ai');
  let aiMoves = 0;
  let distAfter20Ai = null;
  let allLegal = true;
  while (!s.winner && s.moveCount < 120) {
    let m;
    if (s.turn === 'player') {
      const moves = L.getAllMoves(s, 'player');
      m = moves[Math.floor(rng() * moves.length)];
    } else {
      m = L.chooseAiMove(s, 'ai', { rng, history: history.slice(-40) });
      aiMoves++;
    }
    if (!m || !L.isLegalMove(s, m)) { allLegal = false; break; }
    history.push(L.boardHash(s));
    s = L.applyMove(s, m);
    if (aiMoves === 20 && distAfter20Ai === null) distAfter20Ai = L.sumDistanceToTarget(s, 'ai');
  }
  ok(allLegal, '随机玩家对 AI 每步合法、无报错');
  ok(s.moveCount >= 40, '随机玩家对 AI 至少进行 40 步（实际 ' + s.moveCount + ' 步）');
  ok(distAfter20Ai !== null && distAfter20Ai < dist0 - 20,
     'AI 20 步后总距离明显减小（' + dist0 + ' -> ' + distAfter20Ai + '）');
}

if (failures > 0) {
  console.error('FAILED: ' + failures + ' / ' + count + ' 个用例失败');
  process.exit(1);
}
console.log('PASS ' + count + ' 个用例全部通过');
