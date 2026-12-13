'use strict';
/* 陆战军棋（暗棋）纯逻辑：浏览器与 Node 通用，零依赖。
   棋盘坐标：5 列 x 12 行。row 0..5 为蓝方（电脑，上），row 6..11 为红方（玩家，下）。
   每方 5x6 兵站区：大本营 2（后排第 2、4 列）、行营 5（X 形），其余 25 个兵站正好放 25 子。
   山界在 row5/row6 之间，仅第 1、3、5 列（col 0/2/4）可通过。
   铁路：左右两列全线 + 每方前线行与倒数第二行横线。工兵沿铁路任意转弯（BFS），
   其他子沿铁路直行任意距离。行营内棋子不可被吃，且不能直接从行营攻击。 */
(function (global) {
  var COLS = 5, ROWS = 12;
  var TYPES = {
    commander: { name: '司令', rank: 9, count: 1 },
    general:   { name: '军长', rank: 8, count: 1 },
    division:  { name: '师长', rank: 7, count: 2 },
    brigade:   { name: '旅长', rank: 6, count: 2 },
    regiment:  { name: '团长', rank: 5, count: 2 },
    battalion: { name: '营长', rank: 4, count: 2 },
    company:   { name: '连长', rank: 3, count: 3 },
    platoon:   { name: '排长', rank: 2, count: 3 },
    engineer:  { name: '工兵', rank: 1, count: 3 },
    mine:      { name: '地雷', rank: 0, count: 3 },
    bomb:      { name: '炸弹', rank: 0, count: 2 },
    flag:      { name: '军旗', rank: 0, count: 1 }
  };
  var VALUE = { commander: 100, general: 85, division: 65, brigade: 50, regiment: 40,
    battalion: 30, company: 22, platoon: 15, engineer: 18, mine: 25, bomb: 55, flag: 1000 };

  function mulberry32(seed) {
    var a = (seed >>> 0) || 1;
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function shuffle(arr, rng) {
    for (var i = arr.length - 1; i > 0; i--) {
      var j = Math.floor(rng() * (i + 1)); var t = arr[i]; arr[i] = arr[j]; arr[j] = t;
    }
    return arr;
  }
  function inside(r, c) { return r >= 0 && r < ROWS && c >= 0 && c < COLS; }
  function key(r, c) { return r * COLS + c; }
  // local row: 0=后排(大本营行) .. 5=前线行
  function localRow(side, row) { return side === 'blue' ? row : 11 - row; }
  function sideOfRow(row) { return row < 6 ? 'blue' : 'red'; }
  function isCamp(r, c) {
    var lr = localRow(sideOfRow(r), r);
    return (lr === 1 && (c === 1 || c === 3)) || (lr === 2 && c === 2) ||
           (lr === 3 && (c === 1 || c === 3));
  }
  function isHQ(r, c) { return localRow(sideOfRow(r), r) === 0 && (c === 1 || c === 3); }
  function isRail(r, c) {
    if (c === 0 || c === 4) return true;
    var lr = localRow(sideOfRow(r), r);
    return lr === 5 || lr === 1; // 前线横线 + 倒数第二行横线
  }
  function crossingBlocked(r1, r2, c) {
    // 山界：row5<->row6 仅 col 0/2/4 可过
    return ((r1 === 5 && r2 === 6) || (r1 === 6 && r2 === 5)) && !(c === 0 || c === 2 || c === 4);
  }
  function hqCells(side) { return side === 'blue' ? [[0, 1], [0, 3]] : [[11, 1], [11, 3]]; }

  function sidePositions(side) {
    var rows = side === 'blue' ? [0, 1, 2, 3, 4, 5] : [6, 7, 8, 9, 10, 11];
    var out = [];
    rows.forEach(function (r) { for (var c = 0; c < COLS; c++) if (!isCamp(r, c)) out.push([r, c]); });
    return out; // 25 个
  }

  var nextId = 1;
  function makePiece(side, type, r, c) {
    return { id: nextId++, side: side, type: type, rank: TYPES[type].rank,
             row: r, col: c, alive: true, revealed: false };
  }

  function randomSetup(side, rng) {
    rng = rng || Math.random;
    var positions = sidePositions(side);
    var used = {};
    function take(pool) {
      var avail = pool.filter(function (p) { return !used[key(p[0], p[1])]; });
      var p = avail[Math.floor(rng() * avail.length)];
      used[key(p[0], p[1])] = true; return p;
    }
    var pieces = [];
    // 军旗：大本营
    var fp = take(hqCells(side)); pieces.push(makePiece(side, 'flag', fp[0], fp[1]));
    // 地雷：后两排（localRow 0/1），非行营
    var minePool = positions.filter(function (p) { return localRow(side, p[0]) <= 1; });
    for (var i = 0; i < 3; i++) { var mp = take(minePool); pieces.push(makePiece(side, 'mine', mp[0], mp[1])); }
    // 炸弹：不在第一排（前线 localRow 5）
    var bombPool = positions.filter(function (p) { return localRow(side, p[0]) < 5; });
    for (var b = 0; b < 2; b++) { var bp = take(bombPool); pieces.push(makePiece(side, 'bomb', bp[0], bp[1])); }
    // 其余
    var rest = [];
    Object.keys(TYPES).forEach(function (t) {
      if (t === 'flag' || t === 'mine' || t === 'bomb') return;
      for (var k = 0; k < TYPES[t].count; k++) rest.push(t);
    });
    shuffle(rest, rng);
    var free = positions.filter(function (p) { return !used[key(p[0], p[1])]; });
    shuffle(free, rng);
    rest.forEach(function (t, idx) { pieces.push(makePiece(side, t, free[idx][0], free[idx][1])); });
    return pieces;
  }

  function validateSetup(pieces, side) {
    var errors = [];
    if (pieces.length !== 25) errors.push('应为25子，实际' + pieces.length);
    var counts = {}, seen = {};
    pieces.forEach(function (p) {
      counts[p.type] = (counts[p.type] || 0) + 1;
      if (seen[key(p.row, p.col)]) errors.push('位置重叠 ' + p.row + ',' + p.col);
      seen[key(p.row, p.col)] = true;
      if (sideOfRow(p.row) !== side) errors.push(p.type + ' 不在本方区域');
      if (isCamp(p.row, p.col)) errors.push(p.type + ' 不能布在行营');
      var lr = localRow(side, p.row);
      if (p.type === 'flag' && !isHQ(p.row, p.col)) errors.push('军旗必须在大本营');
      if (p.type === 'mine' && lr > 1) errors.push('地雷必须在后两排');
      if (p.type === 'bomb' && lr === 5) errors.push('炸弹不能在第一排');
    });
    Object.keys(TYPES).forEach(function (t) {
      if ((counts[t] || 0) !== TYPES[t].count) errors.push(t + ' 数量应为' + TYPES[t].count);
    });
    return { ok: errors.length === 0, errors: errors };
  }

  function createGame(seed) {
    var rng = seed == null ? Math.random : mulberry32(seed);
    var state = {
      pieces: randomSetup('blue', rng).concat(randomSetup('red', rng)),
      turn: 'red', ply: 0, winner: null, winReason: null,
      history: {}, lastMove: null, log: []
    };
    state.history[hashState(state)] = 1;
    return state;
  }
  function boardMap(state) {
    var m = {};
    state.pieces.forEach(function (p) { if (p.alive) m[key(p.row, p.col)] = p; });
    return m;
  }
  function pieceAt(state, r, c) { return boardMap(state)[key(r, c)] || null; }
  function hashState(state) {
    return state.pieces.filter(function (p) { return p.alive; })
      .map(function (p) { return p.id + '@' + p.row + ',' + p.col; }).sort().join('|') + '#' + state.turn;
  }

  /* 交战裁决：返回 {attackerDies, defenderDies, flagCaptured} */
  function combat(attackerType, defenderType) {
    if (defenderType === 'flag') {
      return { attackerDies: attackerType === 'bomb', defenderDies: true, flagCaptured: true };
    }
    if (attackerType === 'bomb' || defenderType === 'bomb') {
      return { attackerDies: true, defenderDies: true, flagCaptured: false };
    }
    if (defenderType === 'mine') {
      if (attackerType === 'engineer') return { attackerDies: false, defenderDies: true, flagCaptured: false };
      return { attackerDies: true, defenderDies: false, flagCaptured: false };
    }
    var ra = TYPES[attackerType].rank, rd = TYPES[defenderType].rank;
    if (ra > rd) return { attackerDies: false, defenderDies: true, flagCaptured: false };
    if (ra < rd) return { attackerDies: true, defenderDies: false, flagCaptured: false };
    return { attackerDies: true, defenderDies: true, flagCaptured: false };
  }

  function movesForPiece(state, piece, map) {
    if (!piece.alive || piece.type === 'flag' || piece.type === 'mine') return [];
    map = map || boardMap(state);
    var dests = {}, out = [];
    var fromCamp = isCamp(piece.row, piece.col);
    function tryAdd(r, c) {
      if (!inside(r, c) || dests[key(r, c)]) return false;
      var occ = map[key(r, c)];
      if (occ && occ.side === piece.side) return false;
      if (occ && isCamp(r, c)) return false;      // 行营内不可被吃
      if (occ && fromCamp) return false;          // 行营内不能直接攻击
      dests[key(r, c)] = true;
      out.push({ pieceId: piece.id, fromRow: piece.row, fromCol: piece.col,
                 toRow: r, toCol: c, capture: !!occ });
      return true;
    }
    // 普通一步：上下左右；斜线仅进/出行营
    var dirs = [[-1, 0], [1, 0], [0, -1], [0, 1]];
    dirs.forEach(function (d) {
      var r = piece.row + d[0], c = piece.col + d[1];
      if (inside(r, c) && !crossingBlocked(piece.row, r, c)) tryAdd(r, c);
    });
    [[-1, -1], [-1, 1], [1, -1], [1, 1]].forEach(function (d) {
      var r = piece.row + d[0], c = piece.col + d[1];
      if (inside(r, c) && (fromCamp || isCamp(r, c))) tryAdd(r, c);
    });
    // 铁路移动
    if (isRail(piece.row, piece.col)) {
      if (piece.type === 'engineer') {
        // BFS 沿铁路任意转弯，不可穿子
        var visited = {}, queue = [[piece.row, piece.col]];
        visited[key(piece.row, piece.col)] = true;
        while (queue.length) {
          var cur = queue.shift();
          for (var i = 0; i < dirs.length; i++) {
            var r2 = cur[0] + dirs[i][0], c2 = cur[1] + dirs[i][1];
            if (!inside(r2, c2) || visited[key(r2, c2)] || !isRail(r2, c2)) continue;
            if (crossingBlocked(cur[0], r2, c2)) continue;
            visited[key(r2, c2)] = true;
            var occ2 = map[key(r2, c2)];
            if (!occ2) { tryAdd(r2, c2); queue.push([r2, c2]); }
            else if (occ2.side !== piece.side) { tryAdd(r2, c2); } // 吃子后停，不穿过
          }
        }
      } else {
        // 其他子沿铁路直行
        dirs.forEach(function (d) {
          var r = piece.row, c = piece.col;
          while (true) {
            r += d[0]; c += d[1];
            if (!inside(r, c) || !isRail(r, c)) break;
            if (crossingBlocked(r - d[0], r, c)) break;
            var occ = map[key(r, c)];
            if (!occ) { tryAdd(r, c); continue; }
            if (occ.side !== piece.side) tryAdd(r, c);
            break; // 有子挡路
          }
        });
      }
    }
    return out;
  }

  function legalMoves(state, side) {
    var map = boardMap(state), out = [];
    state.pieces.forEach(function (p) {
      if (p.alive && p.side === side) out = out.concat(movesForPiece(state, p, map));
    });
    return out;
  }
  function other(side) { return side === 'red' ? 'blue' : 'red'; }

  function applyMove(state, move) {
    if (state.winner) return { ok: false, error: '对局已结束' };
    var map = boardMap(state);
    var piece = null;
    state.pieces.forEach(function (p) { if (p.id === move.pieceId) piece = p; });
    if (!piece || !piece.alive) return { ok: false, error: '棋子不存在' };
    if (piece.side !== state.turn) return { ok: false, error: '不是该方回合' };
    var legal = movesForPiece(state, piece, map).some(function (m) {
      return m.toRow === move.toRow && m.toCol === move.toCol;
    });
    if (!legal) return { ok: false, error: '非法走法' };
    var defender = map[key(move.toRow, move.toCol)] || null;
    var event = { ok: true, side: piece.side, attacker: piece, defender: defender,
                  fromRow: piece.row, fromCol: piece.col, toRow: move.toRow, toCol: move.toCol,
                  combat: null, commanderDied: null, flagRevealedSide: null, winner: null };
    if (defender) {
      var res = combat(piece.type, defender.type);
      event.combat = res;
      piece.revealed = true; defender.revealed = true; // 交战双方亮明
      if (res.defenderDies) defender.alive = false;
      if (res.attackerDies) piece.alive = false;
      else { piece.row = move.toRow; piece.col = move.toCol; }
      // 司令阵亡亮军旗
      [piece, defender].forEach(function (p) {
        if (p.type === 'commander' && !p.alive) {
          event.commanderDied = p.side;
          state.pieces.forEach(function (q) {
            if (q.side === p.side && q.type === 'flag') q.revealed = true;
          });
          event.flagRevealedSide = p.side;
        }
      });
      if (res.flagCaptured) {
        state.winner = piece.side; state.winReason = '吃掉军旗';
      }
    } else {
      piece.row = move.toRow; piece.col = move.toCol;
    }
    state.ply++;
    state.lastMove = { pieceId: piece.id, fromRow: event.fromRow, fromCol: event.fromCol,
                       toRow: move.toRow, toCol: move.toCol, side: piece.side };
    state.turn = other(state.turn);
    var h = hashState(state);
    state.history[h] = (state.history[h] || 0) + 1;
    if (!state.winner && legalMoves(state, state.turn).length === 0) {
      state.winner = other(state.turn); state.winReason = '对方无子可动';
    }
    event.winner = state.winner; event.winReason = state.winReason;
    return event;
  }

  /* ---------- AI：启发式，不看对方暗棋 ----------
     对未亮明的对方棋子只按“未知”估值（平均军衔、后排雷区风险等），
     仅对已交战亮明 / 司令阵亡后亮出的军旗使用已知信息。 */
  function aiChooseMove(state, side, rng) {
    rng = rng || Math.random;
    var moves = legalMoves(state, side);
    if (!moves.length) return null;
    var map = boardMap(state);
    var byId = {}; state.pieces.forEach(function (p) { byId[p.id] = p; });
    var enemyHQ = hqCells(other(side));
    var ownFlag = null;
    state.pieces.forEach(function (p) { if (p.side === side && p.type === 'flag') ownFlag = p; });
    var aggression = state.ply > 1400 ? 9 : state.ply > 800 ? 5.5 : state.ply > 500 ? 3.4 : state.ply > 220 ? 2.2 : state.ply > 90 ? 1.5 : 1.0;
    var best = null, bestScore = -Infinity;
    moves.forEach(function (m) {
      var piece = byId[m.pieceId];
      var score = rng() * (state.ply > 700 ? 24 : 4);
      var fwd = side === 'blue' ? (m.toRow - m.fromRow) : (m.fromRow - m.toRow);
      score += fwd * 3 * aggression;
      // 向对方大本营推进
      var distHQ = Math.min.apply(null, enemyHQ.map(function (h) {
        return Math.abs(h[0] - m.toRow) + Math.abs(h[1] - m.toCol);
      }));
      var distHQFrom = Math.min.apply(null, enemyHQ.map(function (h) {
        return Math.abs(h[0] - m.fromRow) + Math.abs(h[1] - m.fromCol);
      }));
      score += (distHQFrom - distHQ) * 1.1 * aggression;
      if (isCamp(m.toRow, m.toCol)) score += 10;                 // 进营安全
      if (isCamp(m.fromRow, m.fromCol) && !m.capture) score -= 2;
      // 守旗：紧邻自家军旗的守卫别轻易离开
      if (ownFlag && Math.abs(m.fromRow - ownFlag.row) + Math.abs(m.fromCol - ownFlag.col) <= 1 &&
          Math.abs(m.toRow - ownFlag.row) + Math.abs(m.toCol - ownFlag.col) > 1 && !m.capture) {
        score -= 30;
      }
      // 防守：对方棋子（只看位置，不看身份）逼近自家军旗时，优先拦截/回防
      if (ownFlag) {
        var enemyNearFlag = state.pieces.some(function (q) {
          return q.alive && q.side !== side &&
            Math.abs(q.row - ownFlag.row) + Math.abs(q.col - ownFlag.col) <= 3;
        });
        if (enemyNearFlag) {
          var dFlagFrom = Math.abs(m.fromRow - ownFlag.row) + Math.abs(m.fromCol - ownFlag.col);
          var dFlagTo = Math.abs(m.toRow - ownFlag.row) + Math.abs(m.toCol - ownFlag.col);
          score += (dFlagFrom - dFlagTo) * 7;
          if (m.capture && dFlagTo <= 3) score += 35;
        }
      }
      var target = map[key(m.toRow, m.toCol)];
      if (target) {
        if (target.revealed) {
          if (target.type === 'flag') score += 10000;
          else if (target.type === 'mine') score += piece.type === 'engineer' ? 45 : -80;
          else if (target.type === 'bomb') score += piece.rank >= 7 ? -60 : 5;
          else {
            var diff = piece.rank - target.rank;
            if (piece.type === 'bomb') score += target.rank >= 7 ? 70 : -25;
            else if (diff > 0) score += 30 + VALUE[target.type] * 0.7;
            else if (diff === 0) score += VALUE[target.type] * 0.35 - VALUE[piece.type] * 0.3;
            else score -= 45 + VALUE[piece.type] * 0.5;
          }
        } else {
          // 未知暗棋：按期望估值，低阶子试探、高阶子慎入后排雷区
          var enemyLocal = localRow(other(side), m.toRow);
          var inEnemyHalf = sideOfRow(m.toRow) === other(side);
          score += 10 * aggression - VALUE[piece.type] * 0.22;
          if (piece.type === 'bomb') score -= 30;               // 炸弹别乱碰未知
          if (piece.type === 'engineer') score += inEnemyHalf && enemyLocal <= 1 ? 42 : 12; // 工兵探雷/挖雷
          if (piece.rank >= 7) score -= inEnemyHalf && enemyLocal <= 1 ? 55 : 10; // 大子怕雷怕炸
          if (piece.rank <= 3 && piece.type !== 'engineer') score += 8; // 小子试探
          if (inEnemyHalf && enemyLocal === 0) score += (piece.type === 'engineer' ? 16 : 4) * aggression; // 冲大本营行
          if (isHQ(m.toRow, m.toCol)) score += 75; // 大本营里的子很可能就是军旗，值得一搏
        }
      } else {
        // 落点挨着未知敌子有被吃风险，大子更谨慎；行营内安全
        if (!isCamp(m.toRow, m.toCol)) {
          var threat = 0;
          [[-1,0],[1,0],[0,-1],[0,1]].forEach(function (d) {
            var q = map[key(m.toRow + d[0], m.toCol + d[1])];
            if (q && q.side !== side) threat++;
          });
          score -= threat * (piece.rank >= 7 ? 14 : piece.type === 'bomb' ? 9 : 5);
        }
        if (piece.type === 'engineer' && sideOfRow(m.toRow) === other(side)) score += 6 * aggression;
        if (distHQ <= 1) score += 14 * aggression; // 逼近对方大本营
        if (isHQ(m.toRow, m.toCol)) score += 30;
        if (piece.type === 'bomb' && fwd > 0) score += 2;
      }
      // 防原地往返 / 重复局面
      if (state.lastMove && state.lastMove.pieceId === m.pieceId &&
          m.toRow === state.lastMove.fromRow && m.toCol === state.lastMove.fromCol) score -= 35;
      var simPieces = state.pieces.filter(function (p) { return p.alive && p.id !== (target ? target.id : -1); })
        .map(function (p) {
          return p.id === piece.id ? p.id + '@' + m.toRow + ',' + m.toCol
                                   : p.id + '@' + p.row + ',' + p.col;
        }).sort().join('|') + '#' + other(side);
      var repeats = state.history[simPieces] || 0;
      score -= repeats * 170;
      if (score > bestScore) { bestScore = score; best = m; }
    });
    return best;
  }

  function selfPlay(seed, maxPlies) {
    maxPlies = maxPlies || 2000;
    var rng = mulberry32(seed == null ? 42 : seed);
    var state = createGame(seed == null ? 42 : seed);
    while (!state.winner && state.ply < maxPlies) {
      var move = aiChooseMove(state, state.turn, rng);
      if (!move) break;
      var ev = applyMove(state, move);
      if (!ev.ok) return { ok: false, error: ev.error, ply: state.ply, state: state };
    }
    return { ok: !!state.winner, winner: state.winner, reason: state.winReason,
             ply: state.ply, state: state };
  }

  var api = {
    COLS: COLS, ROWS: ROWS, TYPES: TYPES, VALUE: VALUE,
    AI_VS_AI_MAX_PLY: 1000, // 电脑对电脑观战防长局：达到此步数未分胜负判和（UI 与冒烟测试共用）
    mulberry32: mulberry32, isCamp: isCamp, isHQ: isHQ, isRail: isRail,
    localRow: localRow, sideOfRow: sideOfRow, hqCells: hqCells,
    randomSetup: randomSetup, validateSetup: validateSetup,
    createGame: createGame, boardMap: boardMap, pieceAt: pieceAt,
    combat: combat, movesForPiece: movesForPiece, legalMoves: legalMoves,
    applyMove: applyMove, aiChooseMove: aiChooseMove, selfPlay: selfPlay,
    hashState: hashState, other: other
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  global.Junqi = api;
})(typeof window !== 'undefined' ? window : globalThis);
