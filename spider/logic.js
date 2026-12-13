'use strict';
/*
 * 蜘蛛纸牌（Spider Solitaire）纯逻辑，浏览器与 Node 通用，零依赖。
 *
 * 两副牌共 104 张。花色数可选 1（全黑桃）/ 2（黑桃+红桃）/ 4，
 * 默认单花色。10 列桌面：前 4 列 6 张、后 6 列 5 张，列顶明牌；
 * 牌堆剩 50 张，每次发牌每列一张明牌，共 5 次。
 *
 * 移牌规则（标准规则）：
 * - 可移动的牌组必须是同花色、点数连续递减的明牌序列；
 * - 落点列顶牌点数须比牌组底牌大 1（花色不限），空列可放任意牌组；
 * - 移走后露出的暗牌自动翻开；
 * - 某列顶形成同花色 K→A 完整序列时自动收走（共 8 组收满获胜）；
 * - 有空列时不能发牌。
 * 计分（微软式）：初始 500 分，每移一次 -1，收一组 +100。
 */

var SUITS = ['♠', '♥', '♣', '♦'];

function makeCard(suit, rank, faceUp) {
  return { s: suit, r: rank, up: !!faceUp };
}

function buildDeck(suitCount) {
  var deck = [];
  for (var set = 0; set < 8; set++) {
    var suit = set % suitCount;
    for (var rank = 1; rank <= 13; rank++) deck.push(makeCard(suit, rank, false));
  }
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

function createGame(suitCount, rng) {
  suitCount = suitCount || 1;
  var deck = shuffle(buildDeck(suitCount), rng);
  var piles = [];
  var pos = 0;
  for (var p = 0; p < 10; p++) {
    var n = p < 4 ? 6 : 5;
    var pile = deck.slice(pos, pos + n).map(function (c) { return makeCard(c.s, c.r, false); });
    pile[pile.length - 1].up = true;
    piles.push(pile);
    pos += n;
  }
  var stock = deck.slice(pos).map(function (c) { return makeCard(c.s, c.r, false); });
  return {
    suitCount: suitCount,
    piles: piles,
    stock: stock,
    foundations: 0,     // 已收完整组数（0-8）
    score: 500,
    moves: 0,
    status: 'playing'   // playing / won
  };
}

function cloneGame(state) {
  function clonePile(pile) {
    return pile.map(function (c) { return makeCard(c.s, c.r, c.up); });
  }
  return {
    suitCount: state.suitCount,
    piles: state.piles.map(clonePile),
    stock: clonePile(state.stock),
    foundations: state.foundations,
    score: state.score,
    moves: state.moves,
    status: state.status
  };
}

/*
 * piles[from] 中从 index 到列顶的牌组是否可整体移动：
 * 全部明牌、同花色、点数逐张减 1。
 */
function isMovableSequence(state, from, index) {
  var pile = state.piles[from];
  if (!pile || index < 0 || index >= pile.length) return false;
  for (var i = index; i < pile.length; i++) {
    if (!pile[i].up) return false;
    if (i > index) {
      if (pile[i].s !== pile[index].s) return false;
      if (pile[i].r !== pile[i - 1].r - 1) return false;
    }
  }
  return true;
}

function canPlace(state, from, index, to) {
  if (from === to) return false;
  if (!isMovableSequence(state, from, index)) return false;
  var target = state.piles[to];
  if (!target) return false;
  if (target.length === 0) return true;
  var top = target[target.length - 1];
  return top.up && top.r === state.piles[from][index].r + 1;
}

/* 检查并收走各列顶的完整 K→A 同花色序列（可能连锁，循环至无可收） */
function collectComplete(state) {
  var collected = true;
  while (collected) {
    collected = false;
    for (var p = 0; p < state.piles.length; p++) {
      var pile = state.piles[p];
      if (pile.length < 13) continue;
      var start = pile.length - 13;
      var suit = pile[start].s;
      var okRun = pile[start].r === 13 && pile[start].up;
      for (var i = 1; i < 13 && okRun; i++) {
        var c = pile[start + i];
        if (!c.up || c.s !== suit || c.r !== 13 - i) okRun = false;
      }
      if (okRun) {
        pile.splice(start, 13);
        state.foundations++;
        state.score += 100;
        if (pile.length && !pile[pile.length - 1].up) pile[pile.length - 1].up = true;
        collected = true;
      }
    }
  }
  if (state.foundations >= 8) state.status = 'won';
}

/* 移牌，成功返回新 state，非法返回 null */
function moveCards(state, from, index, to) {
  if (state.status === 'won') return null;
  if (!canPlace(state, from, index, to)) return null;
  var next = cloneGame(state);
  var moving = next.piles[from].splice(index);
  next.piles[to] = next.piles[to].concat(moving);
  var src = next.piles[from];
  if (src.length && !src[src.length - 1].up) src[src.length - 1].up = true;
  next.moves++;
  next.score -= 1;
  collectComplete(next);
  return next;
}

function canDeal(state) {
  return state.status !== 'won' &&
    state.stock.length >= 10 &&
    state.piles.every(function (p) { return p.length > 0; });
}

/* 发牌：每列一张明牌；有空列或牌堆不足返回 null */
function deal(state) {
  if (!canDeal(state)) return null;
  var next = cloneGame(state);
  for (var p = 0; p < 10; p++) {
    var card = next.stock.pop();
    card.up = true;
    next.piles[p].push(card);
  }
  next.moves++;
  collectComplete(next);
  return next;
}

/* 枚举所有合法移动 [{from,index,to}]，供提示用 */
function legalMoves(state) {
  var moves = [];
  for (var from = 0; from < 10; from++) {
    for (var index = 0; index < state.piles[from].length; index++) {
      if (!isMovableSequence(state, from, index)) continue;
      for (var to = 0; to < 10; to++) {
        if (canPlace(state, from, index, to)) moves.push({ from: from, index: index, to: to });
      }
    }
  }
  return moves;
}

var api = {
  SUITS: SUITS,
  makeCard: makeCard,
  buildDeck: buildDeck,
  createGame: createGame,
  isMovableSequence: isMovableSequence,
  canPlace: canPlace,
  moveCards: moveCards,
  canDeal: canDeal,
  deal: deal,
  legalMoves: legalMoves
};

if (typeof module !== 'undefined' && module.exports) {
  module.exports = api;
}
if (typeof window !== 'undefined') {
  window.SpiderLogic = api;
}
