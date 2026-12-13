'use strict';
const J = require('./logic.js');
let n = 0, failed = 0;
function ok(cond, name) {
  n++;
  if (!cond) { failed++; console.log('FAIL: ' + name); }
}
function eq(a, b, name) { ok(a === b, name + ' (got ' + a + ', want ' + b + ')'); }

let idc = 1;
function P(side, type, row, col) {
  return { id: idc++, side, type, rank: J.TYPES[type].rank, row, col, alive: true, revealed: false };
}
function S(pieces, turn) {
  return { pieces, turn: turn || 'red', ply: 0, winner: null, winReason: null,
           history: {}, lastMove: null, log: [] };
}
function canMove(state, piece, r, c) {
  return J.movesForPiece(state, piece).some(m => m.toRow === r && m.toCol === c);
}

// ---- 布阵合法性：多随机种子 ----
for (let seed = 1; seed <= 30; seed++) {
  const st = J.createGame(seed * 77);
  for (const side of ['red', 'blue']) {
    const ps = st.pieces.filter(p => p.side === side);
    const v = J.validateSetup(ps, side);
    ok(v.ok, '布阵合法 seed=' + seed + ' ' + side + ' ' + v.errors.join(';'));
    eq(ps.length, 25, '25子齐全 ' + side);
    const flag = ps.find(p => p.type === 'flag');
    ok(J.isHQ(flag.row, flag.col), '军旗在大本营 ' + side);
    ok(ps.filter(p => p.type === 'mine').every(p => J.localRow(side, p.row) <= 1), '地雷在后两排 ' + side);
    ok(ps.filter(p => p.type === 'bomb').every(p => J.localRow(side, p.row) < 5), '炸弹不在第一排 ' + side);
    ok(ps.every(p => !J.isCamp(p.row, p.col)), '行营无初始子 ' + side);
  }
}
// validateSetup 能抓出非法布阵
{
  const ps = J.randomSetup('red', J.mulberry32(5));
  const flag = ps.find(p => p.type === 'flag');
  const other = ps.find(p => p.type === 'company' && J.localRow('red', p.row) === 5);
  [flag.row, other.row] = [other.row, flag.row];
  [flag.col, other.col] = [other.col, flag.col];
  ok(!J.validateSetup(ps, 'red').ok, '军旗不在大本营应判非法');
}

// ---- 大小比较与交战 ----
{
  const order = ['commander','general','division','brigade','regiment','battalion','company','platoon','engineer'];
  for (let i = 0; i < order.length - 1; i++) {
    const r = J.combat(order[i], order[i + 1]);
    ok(!r.attackerDies && r.defenderDies, J.TYPES[order[i]].name + ' 吃 ' + J.TYPES[order[i+1]].name);
    const r2 = J.combat(order[i + 1], order[i]);
    ok(r2.attackerDies && !r2.defenderDies, J.TYPES[order[i+1]].name + ' 碰 ' + J.TYPES[order[i]].name + ' 死');
  }
  let r = J.combat('division', 'division');
  ok(r.attackerDies && r.defenderDies, '同级同归于尽');
  r = J.combat('bomb', 'commander');
  ok(r.attackerDies && r.defenderDies, '炸弹碰司令同归于尽');
  r = J.combat('platoon', 'bomb');
  ok(r.attackerDies && r.defenderDies, '排长碰炸弹同归于尽');
  r = J.combat('bomb', 'mine');
  ok(r.attackerDies && r.defenderDies, '炸弹碰地雷同归于尽');
  r = J.combat('engineer', 'mine');
  ok(!r.attackerDies && r.defenderDies, '工兵挖地雷');
  r = J.combat('commander', 'mine');
  ok(r.attackerDies && !r.defenderDies, '非工兵碰地雷死（司令亦然）');
  r = J.combat('engineer', 'flag');
  ok(!r.attackerDies && r.defenderDies && r.flagCaptured, '工兵吃军旗');
  r = J.combat('bomb', 'flag');
  ok(r.flagCaptured && r.defenderDies, '炸弹吃军旗判军旗方负');
}

// ---- 普通移动 / 山界 / 斜线 / 不可动子 ----
{
  const a = P('red', 'company', 6, 1), st = S([a]);
  ok(canMove(st, a, 7, 1), '普通一步向后');
  ok(canMove(st, a, 6, 0) && canMove(st, a, 6, 2), '普通一步左右');
  ok(!canMove(st, a, 5, 1), '山界 col1 不可通过');
  ok(!canMove(st, a, 4, 1), '普通子不能跳两格（非铁路列）');
  const b = P('red', 'company', 6, 2), st2 = S([b]);
  ok(canMove(st2, b, 5, 2), '山界 col2 可通过');
  const c = P('red', 'company', 7, 2), st3 = S([c]);
  ok(!canMove(st, c, 6, 1) && !canMove(st3, c, 6, 1), '非行营斜线不可走');
  const flag = P('red', 'flag', 11, 1), mine = P('red', 'mine', 11, 0);
  const st4 = S([flag, mine]);
  eq(J.movesForPiece(st4, flag).length, 0, '军旗不可移动');
  eq(J.movesForPiece(st4, mine).length, 0, '地雷不可移动');
  const d = P('red', 'company', 7, 2), e = P('red', 'platoon', 7, 3);
  ok(!canMove(S([d, e]), d, 7, 3), '不能吃自己人');
}

// ---- 行营 ----
{
  ok(J.isCamp(8, 1) && J.isCamp(9, 2) && J.isCamp(3, 3) && J.isCamp(2, 2), '行营位置');
  eq([0,1,2,3,4,5].reduce((s, r) => s + [0,1,2,3,4].filter(c => J.isCamp(r, c)).length, 0), 5, '蓝方5个行营');
  eq([6,7,8,9,10,11].reduce((s, r) => s + [0,1,2,3,4].filter(c => J.isCamp(r, c)).length, 0), 5, '红方5个行营');
  const atk = P('red', 'commander', 8, 0), inCamp = P('blue', 'platoon', 8, 1);
  ok(!canMove(S([atk, inCamp]), atk, 8, 1), '行营内棋子不可被吃');
  const camper = P('blue', 'general', 8, 1), victim = P('red', 'platoon', 8, 0);
  const st = S([camper, victim], 'blue');
  ok(!canMove(st, camper, 8, 0), '行营内不能直接攻击');
  ok(canMove(st, camper, 7, 0) && canMove(st, camper, 7, 2), '行营可斜线走出到空位');
  const walker = P('red', 'company', 7, 0);
  ok(canMove(S([walker]), walker, 8, 1), '可斜线进入行营');
}

// ---- 铁路 ----
{
  ok(J.isRail(6, 0) && J.isRail(0, 4) && J.isRail(5, 2) && J.isRail(10, 2) && !J.isRail(7, 2), '铁路位置');
  // 非工兵沿铁路直行
  const co = P('red', 'company', 6, 0);
  ok(canMove(S([co]), co, 1, 0), '非工兵沿铁路直行多格');
  ok(!canMove(S([co]), co, 1, 2), '非工兵铁路不能转弯');
  // 铁路被挡
  const co2 = P('red', 'company', 6, 0), blocker = P('blue', 'platoon', 4, 0), beyond = P('blue', 'platoon', 3, 0);
  const st = S([co2, blocker, beyond]);
  ok(canMove(st, co2, 4, 0), '铁路直行可吃挡路敌子');
  ok(!canMove(st, co2, 3, 0) && !canMove(st, co2, 2, 0), '铁路不可穿子');
  // 工兵铁路转弯：6,0 上行到 1,0 再沿横线到 1,2 吃子
  const eng = P('red', 'engineer', 6, 0), target = P('blue', 'mine', 1, 2);
  const st2 = S([eng, target]);
  ok(canMove(st2, eng, 1, 2), '工兵沿铁路转弯移动');
  ok(canMove(st2, eng, 0, 0) && canMove(st2, eng, 1, 4), '工兵铁路任意到达');
  // 工兵不可穿子转弯
  const eng2 = P('red', 'engineer', 6, 0), wall = P('red', 'platoon', 5, 0);
  ok(!canMove(S([eng2, wall]), eng2, 5, 0), '工兵不能进入己子位置');
  ok(canMove(S([eng2, wall]), eng2, 4, 0), '工兵可绕铁路另一端到达（不穿子）');
}

// ---- applyMove：吃旗胜 / 司令阵亡亮旗 / 非法走法 / 无子可动判负 ----
{
  const eng = P('red', 'engineer', 0, 0), flag = P('blue', 'flag', 0, 1);
  const rf = P('red', 'flag', 11, 1), bm = P('blue', 'company', 5, 2);
  const st = S([eng, flag, rf, bm]);
  const ev = J.applyMove(st, { pieceId: eng.id, toRow: 0, toCol: 1 });
  ok(ev.ok && st.winner === 'red' && st.winReason === '吃掉军旗', '吃掉军旗获胜');
}
{
  const cmd = P('red', 'commander', 6, 2), bomb = P('blue', 'bomb', 5, 2);
  const rf = P('red', 'flag', 11, 3), bf = P('blue', 'flag', 0, 1);
  const bc = P('blue', 'company', 4, 2), rc = P('red', 'company', 7, 2);
  const st = S([cmd, bomb, rf, bf, bc, rc]);
  const ev = J.applyMove(st, { pieceId: cmd.id, toRow: 5, toCol: 2 });
  ok(ev.ok && !cmd.alive && !bomb.alive, '司令碰炸弹同归');
  ok(ev.commanderDied === 'red' && rf.revealed, '司令阵亡亮出军旗位置');
  ok(cmd.revealed && bomb.revealed, '交战双方亮明');
}
{
  const a = P('red', 'company', 7, 2);
  const st = S([a, P('red', 'flag', 11, 1), P('blue', 'flag', 0, 1), P('blue', 'company', 4, 2)]);
  const ev = J.applyMove(st, { pieceId: a.id, toRow: 4, toCol: 2 });
  ok(!ev.ok, '非法走法被拒绝');
  eq(st.turn, 'red', '非法走法不换回合');
}
{
  // 蓝方只剩军旗+地雷（不可动），红方走完后蓝方无子可动判负
  const a = P('red', 'company', 7, 2);
  const st = S([a, P('red', 'flag', 11, 1), P('blue', 'flag', 0, 1), P('blue', 'mine', 0, 0)]);
  const ev = J.applyMove(st, { pieceId: a.id, toRow: 7, toCol: 3 });
  ok(ev.ok && st.winner === 'red' && st.winReason === '对方无子可动', '对方无子可动判负');
}

// ---- AI：合法走子 + 自对弈完整分胜负 ----
{
  const st = J.createGame(123);
  const t0 = Date.now();
  const m = J.aiChooseMove(st, 'red', J.mulberry32(9));
  const dt = Date.now() - t0;
  ok(!!m, 'AI 能给出走法');
  ok(J.legalMoves(st, 'red').some(x => x.pieceId === m.pieceId && x.toRow === m.toRow && x.toCol === m.toCol),
     'AI 走法合法');
  ok(dt < 1000, 'AI 单步 <1 秒（' + dt + 'ms）');
}
for (const seed of [222, 444, 888]) {
  const t0 = Date.now();
  const r = J.selfPlay(seed, 2000);
  ok(r.ok && !!r.winner, 'AI 自对弈分出胜负 seed=' + seed + ' winner=' + r.winner +
     ' reason=' + r.reason + ' ply=' + r.ply);
  ok(r.ply <= 2000, '自对弈步数在上限内 seed=' + seed);
  console.log('selfplay seed=' + seed + ' winner=' + r.winner + ' reason=' + r.reason +
              ' ply=' + r.ply + ' ' + (Date.now() - t0) + 'ms');
}

if (failed) { console.log('FAILED ' + failed + '/' + n); process.exit(1); }
console.log('PASS ' + n + ' tests');
