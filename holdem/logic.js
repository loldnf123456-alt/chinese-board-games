'use strict';
/*
 * 德州扑克（Texas Hold'em）纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 玩家（0 号位）对 3 个 AI，起始筹码 1000，小盲 10 / 大盲 20，
 * 庄家位每手轮换。完整四轮下注（翻牌前/翻牌/转牌/河牌），
 * 动作：弃牌/让牌/跟注/加注/全下；最小加注额为上一加注增量。
 * 边池按投入分层结算（buildPots），平局分池、奇数筹码给靠前座位。
 *
 * 如实说明的简化：
 * - 无抽水、无前注；AI 输光自动补到 1000（玩家输光也可一键补码）；
 * - 短筹码全下加注不足最小增量时不重开加注权（按标准规则处理下注额，
 *   但 acted 标记简化为全员重新行动）；
 * - AI 用手牌强度启发式 + 底池赔率决策，非求解器策略。
 */

var SMALL_BLIND = 10;
var BIG_BLIND = 20;
var START_STACK = 1000;
var PLAYER_COUNT = 4;
var SUITS = ['♠', '♥', '♣', '♦'];
var CATEGORY_NAMES = ['高牌', '一对', '两对', '三条', '顺子', '同花', '葫芦', '四条', '同花顺'];

/* 牌：{s:0-3 花色, r:2-14 点数（11=J 12=Q 13=K 14=A）} */
function buildDeck() {
  var deck = [];
  for (var s = 0; s < 4; s++) for (var r = 2; r <= 14; r++) deck.push({ s: s, r: r });
  return deck;
}

function shuffle(deck, rng) {
  rng = rng || Math.random;
  var d = deck.slice();
  for (var i = d.length - 1; i > 0; i--) {
    var j = Math.floor(rng() * (i + 1));
    var tmp = d[i]; d[i] = d[j]; d[j] = tmp;
  }
  return d;
}

/* ---- 牌型判定（5-7 张取最佳五张） ---- */
function evaluate(cards) {
  var ranks = cards.map(function (c) { return c.r; });
  var countByRank = {};
  ranks.forEach(function (r) { countByRank[r] = (countByRank[r] || 0) + 1; });
  var groups = Object.keys(countByRank).map(function (r) {
    return { rank: +r, count: countByRank[r] };
  }).sort(function (a, b) { return b.count - a.count || b.rank - a.rank; });

  var suitCount = [0, 0, 0, 0];
  cards.forEach(function (c) { suitCount[c.s]++; });
  var flushSuit = suitCount.findIndex(function (n) { return n >= 5; });

  function straightHigh(rankSet) {
    var set = {};
    rankSet.forEach(function (r) { set[r] = true; });
    if (set[14]) set[1] = true; // A 可当 1 组成 A-2-3-4-5
    for (var high = 14; high >= 5; high--) {
      var okRun = true;
      for (var i = 0; i < 5; i++) if (!set[high - i]) { okRun = false; break; }
      if (okRun) return high;
    }
    return 0;
  }

  if (flushSuit >= 0) {
    var flushRanks = cards.filter(function (c) { return c.s === flushSuit; })
      .map(function (c) { return c.r; });
    var sfHigh = straightHigh(flushRanks);
    if (sfHigh) return { category: 8, tiebreak: [sfHigh] };
  }
  if (groups[0].count === 4) {
    var quadKicker = Math.max.apply(null, ranks.filter(function (r) { return r !== groups[0].rank; }));
    return { category: 7, tiebreak: [groups[0].rank, quadKicker] };
  }
  if (groups[0].count === 3 && groups[1] && groups[1].count >= 2) {
    return { category: 6, tiebreak: [groups[0].rank, groups[1].rank] };
  }
  if (flushSuit >= 0) {
    var fr = cards.filter(function (c) { return c.s === flushSuit; })
      .map(function (c) { return c.r; }).sort(function (a, b) { return b - a; }).slice(0, 5);
    return { category: 5, tiebreak: fr };
  }
  var sHigh = straightHigh(ranks);
  if (sHigh) return { category: 4, tiebreak: [sHigh] };
  if (groups[0].count === 3) {
    var tripKickers = ranks.filter(function (r) { return r !== groups[0].rank; })
      .sort(function (a, b) { return b - a; }).slice(0, 2);
    return { category: 3, tiebreak: [groups[0].rank].concat(tripKickers) };
  }
  var pairs = groups.filter(function (g) { return g.count === 2; })
    .map(function (g) { return g.rank; }).sort(function (a, b) { return b - a; });
  if (pairs.length >= 2) {
    var tpKicker = Math.max.apply(null, ranks.filter(function (r) {
      return r !== pairs[0] && r !== pairs[1];
    }));
    return { category: 2, tiebreak: [pairs[0], pairs[1], tpKicker] };
  }
  if (pairs.length === 1) {
    var pairKickers = ranks.filter(function (r) { return r !== pairs[0]; })
      .sort(function (a, b) { return b - a; }).slice(0, 3);
    return { category: 1, tiebreak: [pairs[0]].concat(pairKickers) };
  }
  return {
    category: 0,
    tiebreak: ranks.slice().sort(function (a, b) { return b - a; }).slice(0, 5)
  };
}

/* a 胜返回 1，b 胜 -1，平 0 */
function compareHands(a, b) {
  if (a.category !== b.category) return a.category > b.category ? 1 : -1;
  var len = Math.max(a.tiebreak.length, b.tiebreak.length);
  for (var i = 0; i < len; i++) {
    var av = a.tiebreak[i] || 0, bv = b.tiebreak[i] || 0;
    if (av !== bv) return av > bv ? 1 : -1;
  }
  return 0;
}

/* ---- 边池分层 ----
 * players: [{totalBet, folded}]，返回 [{amount, eligible:[座位号]}]
 * 按投入额分层：每层金额 = 层高 × 投入达到该层的人数，
 * 只有未弃牌且投入达到该层者可赢该层。弃牌者的投入留在池中。
 */
function buildPots(players) {
  var levels = [];
  players.forEach(function (p) {
    if (p.totalBet > 0 && levels.indexOf(p.totalBet) < 0) levels.push(p.totalBet);
  });
  levels.sort(function (a, b) { return a - b; });
  var pots = [];
  var prev = 0;
  levels.forEach(function (level) {
    var contributors = players.filter(function (p) { return p.totalBet >= level; }).length;
    var amount = (level - prev) * contributors;
    var eligible = [];
    players.forEach(function (p, i) {
      if (!p.folded && p.totalBet >= level) eligible.push(i);
    });
    if (amount > 0) pots.push({ amount: amount, eligible: eligible });
    prev = level;
  });
  return pots;
}

/* ---- 牌桌状态机 ---- */
function createTable() {
  var players = [];
  for (var i = 0; i < PLAYER_COUNT; i++) {
    players.push({
      stack: START_STACK, hole: [], folded: false, allIn: false,
      bet: 0, totalBet: 0, acted: false, isAI: i !== 0
    });
  }
  return {
    players: players,
    button: -1,
    deck: [],
    board: [],
    street: 'idle',   // idle/preflop/flop/turn/river/showdown
    currentBet: 0,
    lastRaiseSize: BIG_BLIND,
    toAct: -1,
    handNumber: 0,
    winners: [],      // [{player, amount, handName}]
    log: []
  };
}

function cloneTable(state) {
  return {
    players: state.players.map(function (p) {
      return {
        stack: p.stack, hole: p.hole.slice(), folded: p.folded, allIn: p.allIn,
        bet: p.bet, totalBet: p.totalBet, acted: p.acted, isAI: p.isAI
      };
    }),
    button: state.button,
    deck: state.deck.slice(),
    board: state.board.slice(),
    street: state.street,
    currentBet: state.currentBet,
    lastRaiseSize: state.lastRaiseSize,
    toAct: state.toAct,
    handNumber: state.handNumber,
    winners: state.winners.slice(),
    log: state.log.slice()
  };
}

function potTotal(state) {
  return state.players.reduce(function (n, p) { return n + p.totalBet; }, 0);
}

function activePlayers(state) {
  return state.players.filter(function (p) { return !p.folded; });
}

function nextSeat(state, from, predicate) {
  for (var i = 1; i <= PLAYER_COUNT; i++) {
    var seat = (from + i) % PLAYER_COUNT;
    if (predicate(state.players[seat], seat)) return seat;
  }
  return -1;
}

function postBet(state, seat, amount) {
  var p = state.players[seat];
  var pay = Math.min(amount, p.stack);
  p.stack -= pay;
  p.bet += pay;
  p.totalBet += pay;
  if (p.stack === 0) p.allIn = true;
  return pay;
}

function startHand(state, rng) {
  var next = cloneTable(state);
  next.handNumber++;
  next.button = (next.button + 1) % PLAYER_COUNT;
  next.board = [];
  next.winners = [];
  next.log = [];
  next.deck = shuffle(buildDeck(), rng);
  next.players.forEach(function (p) {
    if (p.stack <= 0) p.stack = START_STACK; // 输光补码（简化）
    p.hole = [next.deck.pop(), next.deck.pop()];
    p.folded = false;
    p.allIn = false;
    p.bet = 0;
    p.totalBet = 0;
    p.acted = false;
  });
  var sb = (next.button + 1) % PLAYER_COUNT;
  var bb = (next.button + 2) % PLAYER_COUNT;
  postBet(next, sb, SMALL_BLIND);
  postBet(next, bb, BIG_BLIND);
  next.currentBet = BIG_BLIND;
  next.lastRaiseSize = BIG_BLIND;
  next.street = 'preflop';
  next.toAct = (next.button + 3) % PLAYER_COUNT;
  next.log.push('第 ' + next.handNumber + ' 手，庄家 ' + next.button + ' 号位');
  return next;
}

function legalActions(state, seat) {
  var p = state.players[seat];
  var toCall = Math.min(state.currentBet - p.bet, p.stack);
  var minRaiseTo = state.currentBet + state.lastRaiseSize;
  return {
    canFold: true,
    canCheck: state.currentBet === p.bet,
    callAmount: Math.max(0, toCall),
    minRaiseTo: Math.min(minRaiseTo, p.bet + p.stack),
    maxRaiseTo: p.bet + p.stack,
    canRaise: p.bet + p.stack > state.currentBet
  };
}

function roundComplete(state) {
  return activePlayers(state).every(function (p) {
    return p.allIn || (p.acted && p.bet === state.currentBet);
  });
}

function settleShowdown(state) {
  // 补齐公共牌
  while (state.board.length < 5) state.board.push(state.deck.pop());
  state.street = 'showdown';
  state.toAct = -1;
  var pots = buildPots(state.players);
  var awards = {};
  pots.forEach(function (pot) {
    var best = null;
    var winners = [];
    pot.eligible.forEach(function (seat) {
      var hand = evaluate(state.players[seat].hole.concat(state.board));
      if (!best || compareHands(hand, best) > 0) {
        best = hand;
        winners = [seat];
      } else if (compareHands(hand, best) === 0) {
        winners.push(seat);
      }
    });
    var share = Math.floor(pot.amount / winners.length);
    var odd = pot.amount - share * winners.length;
    winners.forEach(function (seat, i) {
      var amount = share + (i === 0 ? odd : 0);
      awards[seat] = (awards[seat] || 0) + amount;
      state.players[seat].stack += amount;
    });
    winners.forEach(function (seat) {
      state.winners.push({
        player: seat,
        amount: share + (seat === winners[0] ? odd : 0),
        handName: CATEGORY_NAMES[best.category]
      });
    });
  });
}

function awardUncontested(state) {
  var winnerSeat = state.players.findIndex(function (p) { return !p.folded; });
  var amount = potTotal(state);
  state.players[winnerSeat].stack += amount;
  state.winners = [{ player: winnerSeat, amount: amount, handName: '其余玩家弃牌' }];
  state.street = 'showdown';
  state.toAct = -1;
}

function advanceStreet(state) {
  var order = ['preflop', 'flop', 'turn', 'river'];
  var nextStreet = order[order.indexOf(state.street) + 1];
  if (!nextStreet) { settleShowdown(state); return; }
  state.street = nextStreet;
  var dealCount = nextStreet === 'flop' ? 3 : 1;
  for (var i = 0; i < dealCount; i++) state.board.push(state.deck.pop());
  state.currentBet = 0;
  state.lastRaiseSize = BIG_BLIND;
  state.players.forEach(function (p) { p.bet = 0; p.acted = false; });
  // 若至多一人还能行动（其余全下），直接发完牌摊牌
  var canAct = activePlayers(state).filter(function (p) { return !p.allIn; });
  if (canAct.length <= 1) {
    if (state.street === 'river') { settleShowdown(state); return; }
    advanceStreet(state);
    return;
  }
  state.toAct = nextSeat(state, state.button, function (p) { return !p.folded && !p.allIn; });
}

/*
 * 执行动作。action: {type:'fold'|'check'|'call'|'raise'|'allin', amount?:加注到多少}
 * 非法动作返回 null。
 */
function applyAction(state, seat, action) {
  if (state.toAct !== seat) return null;
  var next = cloneTable(state);
  var p = next.players[seat];
  var legal = legalActions(next, seat);

  if (action.type === 'fold') {
    p.folded = true;
    p.acted = true;
  } else if (action.type === 'check') {
    if (!legal.canCheck) return null;
    p.acted = true;
  } else if (action.type === 'call') {
    if (legal.callAmount <= 0) return null;
    postBet(next, seat, legal.callAmount);
    p.acted = true;
  } else if (action.type === 'raise' || action.type === 'allin') {
    var raiseTo = action.type === 'allin' ? legal.maxRaiseTo : action.amount;
    if (!legal.canRaise || raiseTo > legal.maxRaiseTo || raiseTo <= next.currentBet) return null;
    if (raiseTo < legal.minRaiseTo && raiseTo !== legal.maxRaiseTo) return null;
    var increment = raiseTo - next.currentBet;
    postBet(next, seat, raiseTo - p.bet);
    if (increment >= next.lastRaiseSize) next.lastRaiseSize = increment;
    next.currentBet = raiseTo;
    next.players.forEach(function (q, i) { if (i !== seat && !q.folded) q.acted = false; });
    p.acted = true;
  } else {
    return null;
  }

  if (activePlayers(next).length === 1) {
    awardUncontested(next);
    return next;
  }
  if (roundComplete(next)) {
    advanceStreet(next);
    return next;
  }
  next.toAct = nextSeat(next, seat, function (q) {
    return !q.folded && !q.allIn && (!q.acted || q.bet < next.currentBet);
  });
  return next;
}

/* ---- AI ---- */
/* 翻牌前强度 0-1（对子/高张/同花/连张启发式） */
function preflopStrength(hole) {
  var hi = Math.max(hole[0].r, hole[1].r);
  var lo = Math.min(hole[0].r, hole[1].r);
  if (hi === lo) return 0.55 + (hi - 2) / 12 * 0.45;
  var score = (hi - 2) / 12 * 0.45 + (lo - 2) / 12 * 0.25;
  if (hole[0].s === hole[1].s) score += 0.06;
  var gap = hi - lo;
  if (gap === 1) score += 0.05;
  else if (gap === 2) score += 0.02;
  if (hi === 14) score += 0.08;
  return Math.min(0.95, score);
}

/* 翻牌后强度 0-1：成牌类别 + 踢脚微调 + 听牌加成 */
function postflopStrength(hole, board) {
  var hand = evaluate(hole.concat(board));
  var base = [0.18, 0.42, 0.62, 0.76, 0.86, 0.9, 0.95, 0.98, 1][hand.category];
  // 一对时区分顶对/弱对
  if (hand.category === 1) {
    var boardMax = Math.max.apply(null, board.map(function (c) { return c.r; }));
    if (hand.tiebreak[0] >= boardMax) base = 0.55;
    else if (!hole.some(function (c) { return c.r === hand.tiebreak[0]; })) base = 0.3;
  }
  // 同花听牌 / 顺子听牌
  var all = hole.concat(board);
  var suitCount = [0, 0, 0, 0];
  all.forEach(function (c) { suitCount[c.s]++; });
  if (hand.category < 5 && Math.max.apply(null, suitCount) === 4) base += 0.12;
  var rankSet = {};
  all.forEach(function (c) { rankSet[c.r] = true; });
  if (rankSet[14]) rankSet[1] = true;
  if (hand.category < 4) {
    for (var high = 14; high >= 5; high--) {
      var miss = 0;
      for (var i = 0; i < 5; i++) if (!rankSet[high - i]) miss++;
      if (miss === 1) { base += 0.1; break; }
    }
  }
  return Math.min(0.99, base);
}

function handStrength(state, seat) {
  var hole = state.players[seat].hole;
  return state.board.length === 0
    ? preflopStrength(hole)
    : postflopStrength(hole, state.board);
}

function chooseAiAction(state, seat, rng) {
  rng = rng || Math.random;
  var legal = legalActions(state, seat);
  var strength = handStrength(state, seat) + (rng() - 0.5) * 0.12;
  var pot = potTotal(state);
  var call = legal.callAmount;

  if (call === 0) {
    if (strength > 0.62 && legal.canRaise && rng() < 0.85) {
      var betSize = Math.max(BIG_BLIND, Math.round(pot * (0.5 + rng() * 0.5) / 10) * 10);
      var raiseTo = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, state.currentBet + betSize));
      return { type: 'raise', amount: raiseTo };
    }
    return { type: 'check' };
  }
  var potOdds = call / (pot + call);
  if (strength > 0.82 && legal.canRaise && rng() < 0.8) {
    var raiseSize = Math.max(state.lastRaiseSize, Math.round(pot * 0.75 / 10) * 10);
    var to = Math.min(legal.maxRaiseTo, Math.max(legal.minRaiseTo, state.currentBet + raiseSize));
    if (to > state.currentBet) return { type: 'raise', amount: to };
  }
  if (strength > potOdds + 0.08 || call <= BIG_BLIND && strength > 0.3) {
    return { type: 'call' };
  }
  // 偶尔诈唬
  if (legal.canRaise && rng() < 0.04) {
    return { type: 'raise', amount: Math.min(legal.maxRaiseTo, legal.minRaiseTo) };
  }
  return { type: 'fold' };
}

var api = {
  SMALL_BLIND: SMALL_BLIND,
  BIG_BLIND: BIG_BLIND,
  START_STACK: START_STACK,
  PLAYER_COUNT: PLAYER_COUNT,
  SUITS: SUITS,
  CATEGORY_NAMES: CATEGORY_NAMES,
  buildDeck: buildDeck,
  evaluate: evaluate,
  compareHands: compareHands,
  buildPots: buildPots,
  createTable: createTable,
  startHand: startHand,
  legalActions: legalActions,
  applyAction: applyAction,
  potTotal: potTotal,
  handStrength: handStrength,
  chooseAiAction: chooseAiAction
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.HoldemLogic = api;
}
