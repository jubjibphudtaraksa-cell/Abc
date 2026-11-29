'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ChessGame, START_FEN, parseFen, perft, sqIndex } = require('../src/chess/ChessEngine');

// ---- Perft: ตัวเลขอ้างอิงมาตรฐานของวงการหมากรุก ----
const PERFT = [
  ['ตำแหน่งเริ่มต้น', START_FEN, [20, 400, 8902]],
  ['Kiwipete (castling/pin)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['En passant/ปลายเกม', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['เลื่อนขั้น/castling', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['ตำแหน่งที่ 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];
for (const [name, fen, counts] of PERFT) {
  test(`perft: ${name}`, () => {
    const pos = parseFen(fen);
    counts.forEach((expected, i) => assert.strictEqual(perft(pos, i + 1), expected, `depth ${i + 1}`));
  });
}

const play = (g, moves) => moves.split(' ').map((m) => g.move(m.slice(0, 2), m.slice(2, 4), m[4]));

test('Fool\'s mate = รุกฆาต ดำชนะ', () => {
  const g = new ChessGame();
  play(g, 'f2f3 e7e5 g2g4 d8h4');
  assert.deepStrictEqual([g.status.reason, g.status.result], ['checkmate', '0-1']);
  assert.strictEqual(g.move('a2', 'a3').error, 'GAME_OVER');
});

test('Stalemate', () => {
  const g = new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.deepStrictEqual([g.status.reason, g.status.result], ['stalemate', '1/2-1/2']);
});

test('En passant', () => {
  const g = new ChessGame();
  play(g, 'e2e4 a7a6 e4e5 d7d5');
  assert.strictEqual(g.move('e5', 'd6').ok, true);
  assert.strictEqual(g.pos.board[sqIndex('d5')], null);
  assert.strictEqual(g.pos.board[sqIndex('d6')], 'P');
});

test('Castling: ทำได้ / ห้ามผ่านช่องที่ถูกรุก', () => {
  const ok = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.strictEqual(ok.move('e1', 'g1').ok, true);
  assert.strictEqual(ok.pos.board[sqIndex('f1')], 'R');

  const blocked = new ChessGame('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
  assert.strictEqual(blocked.move('e1', 'g1').error, 'ILLEGAL_MOVE');
  assert.strictEqual(blocked.move('e1', 'c1').ok, true);
});

test('Pawn promotion ต้องระบุตัวที่เลื่อนขั้น', () => {
  const g = new ChessGame('8/P6k/8/8/8/8/7K/8 w - - 0 1');
  assert.strictEqual(g.move('a7', 'a8').error, 'PROMOTION_REQUIRED');
  assert.strictEqual(g.move('a7', 'a8', 'q').ok, true);
  assert.strictEqual(g.pos.board[sqIndex('a8')], 'Q');
});

test('Threefold repetition', () => {
  const g = new ChessGame();
  play(g, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.strictEqual(g.status.reason, 'threefold');
});

test('Fifty-move rule', () => {
  const g = new ChessGame('k7/8/8/8/8/8/8/K6R w - - 99 80');
  assert.strictEqual(g.move('h1', 'h2').ok, true);
  assert.strictEqual(g.status.reason, 'fifty_move');
});

test('Insufficient material', () => {
  assert.strictEqual(new ChessGame('k7/8/8/8/8/8/8/K1B5 w - - 0 1').status.reason, 'insufficient_material');
  assert.strictEqual(new ChessGame('k7/8/8/8/8/8/8/K1R5 w - - 0 1').status.over, false);
});

test('Server ปฏิเสธการเดินผิดกติกา', () => {
  const g = new ChessGame();
  assert.strictEqual(g.move('e7', 'e5').error, 'ILLEGAL_MOVE'); // ไม่ใช่ตาของดำ
  assert.strictEqual(g.move('e2', 'e5').error, 'ILLEGAL_MOVE'); // เดินสามช่อง
  assert.strictEqual(g.move('z9', 'e5').error, 'INVALID_SQUARE');
  assert.deepStrictEqual(g.movesFrom('g1').sort(), ['f3', 'h3']);
});
'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { ChessGame, START_FEN, parseFen, perft, sqIndex } = require('../src/chess/ChessEngine');

// ---- Perft: ตัวเลขอ้างอิงมาตรฐานของวงการหมากรุก ----
const PERFT = [
  ['ตำแหน่งเริ่มต้น', START_FEN, [20, 400, 8902]],
  ['Kiwipete (castling/pin)', 'r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', [48, 2039, 97862]],
  ['En passant/ปลายเกม', '8/2p5/3p4/KP5r/1R3p1k/8/4P1P1/8 w - - 0 1', [14, 191, 2812, 43238]],
  ['เลื่อนขั้น/castling', 'r3k2r/Pppp1ppp/1b3nbN/nP6/BBP1P3/q4N2/Pp1P2PP/R2Q1RK1 w kq - 0 1', [6, 264, 9467]],
  ['ตำแหน่งที่ 5', 'rnbq1k1r/pp1Pbppp/2p5/8/2B5/8/PPP1NnPP/RNBQK2R w KQ - 1 8', [44, 1486, 62379]],
];
for (const [name, fen, counts] of PERFT) {
  test(`perft: ${name}`, () => {
    const pos = parseFen(fen);
    counts.forEach((expected, i) => assert.strictEqual(perft(pos, i + 1), expected, `depth ${i + 1}`));
  });
}

const play = (g, moves) => moves.split(' ').map((m) => g.move(m.slice(0, 2), m.slice(2, 4), m[4]));

test('Fool\'s mate = รุกฆาต ดำชนะ', () => {
  const g = new ChessGame();
  play(g, 'f2f3 e7e5 g2g4 d8h4');
  assert.deepStrictEqual([g.status.reason, g.status.result], ['checkmate', '0-1']);
  assert.strictEqual(g.move('a2', 'a3').error, 'GAME_OVER');
});

test('Stalemate', () => {
  const g = new ChessGame('7k/5Q2/6K1/8/8/8/8/8 b - - 0 1');
  assert.deepStrictEqual([g.status.reason, g.status.result], ['stalemate', '1/2-1/2']);
});

test('En passant', () => {
  const g = new ChessGame();
  play(g, 'e2e4 a7a6 e4e5 d7d5');
  assert.strictEqual(g.move('e5', 'd6').ok, true);
  assert.strictEqual(g.pos.board[sqIndex('d5')], null);
  assert.strictEqual(g.pos.board[sqIndex('d6')], 'P');
});

test('Castling: ทำได้ / ห้ามผ่านช่องที่ถูกรุก', () => {
  const ok = new ChessGame('r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1');
  assert.strictEqual(ok.move('e1', 'g1').ok, true);
  assert.strictEqual(ok.pos.board[sqIndex('f1')], 'R');

  const blocked = new ChessGame('r3k2r/8/8/8/8/8/5r2/R3K2R w KQkq - 0 1');
  assert.strictEqual(blocked.move('e1', 'g1').error, 'ILLEGAL_MOVE');
  assert.strictEqual(blocked.move('e1', 'c1').ok, true);
});

test('Pawn promotion ต้องระบุตัวที่เลื่อนขั้น', () => {
  const g = new ChessGame('8/P6k/8/8/8/8/7K/8 w - - 0 1');
  assert.strictEqual(g.move('a7', 'a8').error, 'PROMOTION_REQUIRED');
  assert.strictEqual(g.move('a7', 'a8', 'q').ok, true);
  assert.strictEqual(g.pos.board[sqIndex('a8')], 'Q');
});

test('Threefold repetition', () => {
  const g = new ChessGame();
  play(g, 'g1f3 g8f6 f3g1 f6g8 g1f3 g8f6 f3g1 f6g8');
  assert.strictEqual(g.status.reason, 'threefold');
});

test('Fifty-move rule', () => {
  const g = new ChessGame('k7/8/8/8/8/8/8/K6R w - - 99 80');
  assert.strictEqual(g.move('h1', 'h2').ok, true);
  assert.strictEqual(g.status.reason, 'fifty_move');
});

test('Insufficient material', () => {
  assert.strictEqual(new ChessGame('k7/8/8/8/8/8/8/K1B5 w - - 0 1').status.reason, 'insufficient_material');
  assert.strictEqual(new ChessGame('k7/8/8/8/8/8/8/K1R5 w - - 0 1').status.over, false);
});

test('Server ปฏิเสธการเดินผิดกติกา', () => {
  const g = new ChessGame();
  assert.strictEqual(g.move('e7', 'e5').error, 'ILLEGAL_MOVE'); // ไม่ใช่ตาของดำ
  assert.strictEqual(g.move('e2', 'e5').error, 'ILLEGAL_MOVE'); // เดินสามช่อง
  assert.strictEqual(g.move('z9', 'e5').error, 'INVALID_SQUARE');
  assert.deepStrictEqual(g.movesFrom('g1').sort(), ['f3', 'h3']);
});
