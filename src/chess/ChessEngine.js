'use strict';
/**
 * ChessEngine — แกนกติกาหมากรุกของ VEX CHESS ONLINE
 * Server เป็นผู้ตัดสินทุกการเดิน ห้ามเชื่อข้อมูลจาก Client
 *
 * การเก็บกระดาน: อาร์เรย์ 64 ช่อง, index 0 = a8 ... index 63 = h1
 * ตัวพิมพ์ใหญ่ = ขาว (PNBRQK), ตัวพิมพ์เล็ก = ดำ (pnbrqk)
 */

const FILES = 'abcdefgh';
const START_FEN = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
const SQ_RE = /^[a-h][1-8]$/;

const sqName = (i) => FILES[i & 7] + (8 - (i >> 3));
const sqIndex = (n) => (8 - Number(n[1])) * 8 + FILES.indexOf(n[0]);
const colorOf = (p) => (p === p.toUpperCase() ? 'w' : 'b');
const inBoard = (r, c) => r >= 0 && r < 8 && c >= 0 && c < 8;

const KNIGHT = [[-2, -1], [-2, 1], [-1, -2], [-1, 2], [1, -2], [1, 2], [2, -1], [2, 1]];
const DIAG = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const ORTHO = [[-1, 0], [1, 0], [0, -1], [0, 1]];
const KING = [...DIAG, ...ORTHO];

/* ---------- FEN ---------- */

function parseFen(fen) {
  const parts = String(fen).trim().split(/\s+/);
  if (parts.length < 4) throw new Error('FEN ไม่ถูกต้อง');
  const board = [];
  for (const ch of parts[0]) {
    if (ch === '/') continue;
    if (/\d/.test(ch)) for (let i = 0; i < Number(ch); i++) board.push(null);
    else board.push(ch);
  }
  if (board.length !== 64) throw new Error('FEN ไม่ถูกต้อง: กระดานต้องมี 64 ช่อง');
  return {
    board,
    turn: parts[1] === 'b' ? 'b' : 'w',
    castling: parts[2] === '-' ? '' : parts[2],
    ep: parts[3] === '-' ? -1 : sqIndex(parts[3]),
    halfmove: Number(parts[4] ?? 0),
    fullmove: Number(parts[5] ?? 1),
  };
}

function toFen(pos) {
  const rows = [];
  for (let r = 0; r < 8; r++) {
    let row = '';
    let empty = 0;
    for (let c = 0; c < 8; c++) {
      const p = pos.board[r * 8 + c];
      if (!p) empty++;
      else {
        if (empty) row += empty;
        empty = 0;
        row += p;
      }
    }
    if (empty) row += empty;
    rows.push(row);
  }
  return `${rows.join('/')} ${pos.turn} ${pos.castling || '-'} ${pos.ep >= 0 ? sqName(pos.ep) : '-'} ${pos.halfmove} ${pos.fullmove}`;
}

/* ---------- ตรวจว่าช่องถูกโจมตีหรือไม่ ---------- */

function attacked(board, sq, by) {
  const r = sq >> 3;
  const c = sq & 7;

  // เบี้ย: เบี้ยขาวอยู่แถวล่าง (r+1) โจมตีขึ้น, เบี้ยดำอยู่แถวบน (r-1) โจมตีลง
  const pr = by === 'w' ? r + 1 : r - 1;
  const pawn = by === 'w' ? 'P' : 'p';
  for (const dc of [-1, 1]) {
    if (inBoard(pr, c + dc) && board[pr * 8 + c + dc] === pawn) return true;
  }

  const knight = by === 'w' ? 'N' : 'n';
  for (const [dr, dc] of KNIGHT) {
    if (inBoard(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === knight) return true;
  }

  const king = by === 'w' ? 'K' : 'k';
  for (const [dr, dc] of KING) {
    if (inBoard(r + dr, c + dc) && board[(r + dr) * 8 + c + dc] === king) return true;
  }

  // ตัวที่เดินไกล: บิชอป/ควีน (แนวทแยง) และ rook/ควีน (แนวตรง)
  const slide = (dirs, kinds) => {
    for (const [dr, dc] of dirs) {
      let rr = r + dr;
      let cc = c + dc;
      while (inBoard(rr, cc)) {
        const p = board[rr * 8 + cc];
        if (p) {
          if (colorOf(p) === by && kinds.includes(p.toLowerCase())) return true;
          break;
        }
        rr += dr;
        cc += dc;
      }
    }
    return false;
  };
  return slide(DIAG, 'bq') || slide(ORTHO, 'rq');
}

const kingSquare = (board, color) => board.indexOf(color === 'w' ? 'K' : 'k');

function inCheck(pos) {
  const ks = kingSquare(pos.board, pos.turn);
  return ks !== -1 && attacked(pos.board, ks, pos.turn === 'w' ? 'b' : 'w');
}

/* ---------- สร้างการเดิน ---------- */

// flags: c=กินหมาก, d=เบี้ยเดินสองช่อง, e=en passant, p=เลื่อนขั้น, k=ฝั่งคิง castling, q=ฝั่งควีน castling
function pseudoMoves(pos) {
  const { board, turn } = pos;
  const me = turn;
  const opp = me === 'w' ? 'b' : 'w';
  const out = [];
  const add = (from, to, piece, captured, flags = '', promotion) =>
    out.push({ from, to, piece, captured, flags, promotion });

  for (let from = 0; from < 64; from++) {
    const p = board[from];
    if (!p || colorOf(p) !== me) continue;
    const t = p.toLowerCase();
    const r = from >> 3;
    const c = from & 7;

    if (t === 'p') {
      const dir = me === 'w' ? -1 : 1;
      const startRow = me === 'w' ? 6 : 1;
      const lastRow = me === 'w' ? 0 : 7;
      const push = (to, cap, flags) => {
        if (to >> 3 === lastRow) for (const pr of 'qrbn') add(from, to, p, cap, flags + 'p', pr);
        else add(from, to, p, cap, flags);
      };
      const r1 = r + dir;
      if (inBoard(r1, c) && !board[r1 * 8 + c]) {
        push(r1 * 8 + c, null, '');
        if (r === startRow && !board[(r + 2 * dir) * 8 + c]) add(from, (r + 2 * dir) * 8 + c, p, null, 'd');
      }
      for (const dc of [-1, 1]) {
        const cc = c + dc;
        if (!inBoard(r1, cc)) continue;
        const to = r1 * 8 + cc;
        const target = board[to];
        if (target && colorOf(target) === opp) push(to, target, 'c');
        else if (!target && to === pos.ep) add(from, to, p, me === 'w' ? 'p' : 'P', 'ce');
      }
    } else if (t === 'n' || t === 'k') {
      for (const [dr, dc] of t === 'n' ? KNIGHT : KING) {
        const rr = r + dr;
        const cc = c + dc;
        if (!inBoard(rr, cc)) continue;
        const target = board[rr * 8 + cc];
        if (!target) add(from, rr * 8 + cc, p, null);
        else if (colorOf(target) === opp) add(from, rr * 8 + cc, p, target, 'c');
      }
      if (t === 'k') {
        // Castling: คิงต้องไม่ถูกรุก, ช่องที่ผ่านต้องว่างและไม่ถูกโจมตี
        const base = me === 'w' ? 56 : 0;
        const rook = me === 'w' ? 'R' : 'r';
        if (from === base + 4 && !attacked(board, from, opp)) {
          if (pos.castling.includes(me === 'w' ? 'K' : 'k') && board[base + 7] === rook &&
              !board[base + 5] && !board[base + 6] &&
              !attacked(board, base + 5, opp) && !attacked(board, base + 6, opp)) {
            add(from, base + 6, p, null, 'k');
          }
          if (pos.castling.includes(me === 'w' ? 'Q' : 'q') && board[base] === rook &&
              !board[base + 1] && !board[base + 2] && !board[base + 3] &&
              !attacked(board, base + 3, opp) && !attacked(board, base + 2, opp)) {
            add(from, base + 2, p, null, 'q');
          }
        }
      }
    } else {
      const dirs = t === 'b' ? DIAG : t === 'r' ? ORTHO : KING;
      for (const [dr, dc] of dirs) {
        let rr = r + dr;
        let cc = c + dc;
        while (inBoard(rr, cc)) {
          const target = board[rr * 8 + cc];
          if (!target) add(from, rr * 8 + cc, p, null);
          else {
            if (colorOf(target) === opp) add(from, rr * 8 + cc, p, target, 'c');
            break;
          }
          rr += dr;
          cc += dc;
        }
      }
    }
  }
  return out;
}

// ทำการเดินแล้วคืนสถานะใหม่ (ไม่แก้ของเดิม)
function applyMove(pos, m) {
  const b = pos.board.slice();
  const me = pos.turn;
  b[m.from] = null;
  if (m.flags.includes('e')) b[m.to + (me === 'w' ? 8 : -8)] = null;
  b[m.to] = m.promotion ? (me === 'w' ? m.promotion.toUpperCase() : m.promotion.toLowerCase()) : m.piece;

  const base = me === 'w' ? 56 : 0;
  if (m.flags.includes('k')) { b[base + 5] = b[base + 7]; b[base + 7] = null; }
  if (m.flags.includes('q')) { b[base + 3] = b[base]; b[base] = null; }

  // อัปเดตสิทธิ์ Castling เมื่อคิง/rook ขยับ หรือ rook ถูกกิน
  let castling = pos.castling;
  const strip = { 60: 'KQ', 63: 'K', 56: 'Q', 4: 'kq', 7: 'k', 0: 'q' };
  for (const sq of [m.from, m.to]) {
    if (strip[sq]) for (const ch of strip[sq]) castling = castling.replace(ch, '');
  }

  const isPawn = m.piece.toLowerCase() === 'p';
  return {
    board: b,
    turn: me === 'w' ? 'b' : 'w',
    castling,
    ep: m.flags.includes('d') ? (m.from + m.to) / 2 : -1,
    halfmove: isPawn || m.captured ? 0 : pos.halfmove + 1,
    fullmove: pos.fullmove + (me === 'b' ? 1 : 0),
  };
}

// การเดินที่ถูกกติกาจริง: เดินแล้วคิงตัวเองต้องไม่ถูกรุก
function legalMoves(pos) {
  return pseudoMoves(pos).filter((m) => {
    const np = applyMove(pos, m);
    const ks = kingSquare(np.board, pos.turn);
    return ks !== -1 && !attacked(np.board, ks, np.turn);
  });
}

/* ---------- ตัดสินเสมอ ---------- */

// กำลังหมากไม่พอที่จะรุกฆาต: K-K, K+minor, หรือบิชอปล้วนสีช่องเดียวกัน
function insufficientMaterial(board) {
  const rest = [];
  board.forEach((p, i) => {
    if (p && p.toLowerCase() !== 'k') rest.push({ t: p.toLowerCase(), sq: i });
  });
  if (rest.length === 0) return true;
  if (rest.length === 1 && (rest[0].t === 'b' || rest[0].t === 'n')) return true;
  if (rest.every((x) => x.t === 'b')) {
    const shade = (i) => ((i >> 3) + (i & 7)) & 1;
    return rest.every((x) => shade(x.sq) === shade(rest[0].sq));
  }
  return false;
}

// กุญแจตำแหน่งสำหรับ Threefold (ช่อง en passant นับเฉพาะเมื่อกินได้จริง)
function posKey(pos) {
  const epOk = pos.ep >= 0 && legalMoves(pos).some((m) => m.flags.includes('e'));
  return `${toFen(pos).split(' ').slice(0, 3).join(' ')} ${epOk ? sqName(pos.ep) : '-'}`;
}

/* ---------- เกมหนึ่งกระดาน ---------- */

class ChessGame {
  constructor(fen = START_FEN) {
    this.pos = parseFen(fen);
    this.keys = [posKey(this.pos)];
    this.history = []; // รายการเดินแบบ UCI เช่น e2e4, e7e8q
    this.status = this._evaluate();
  }

  _evaluate() {
    const check = inCheck(this.pos);
    if (legalMoves(this.pos).length === 0) {
      if (check) return { over: true, result: this.pos.turn === 'w' ? '0-1' : '1-0', reason: 'checkmate', check };
      return { over: true, result: '1/2-1/2', reason: 'stalemate', check };
    }
    if (insufficientMaterial(this.pos.board)) return { over: true, result: '1/2-1/2', reason: 'insufficient_material', check };
    const last = this.keys[this.keys.length - 1];
    if (this.keys.filter((k) => k === last).length >= 3) return { over: true, result: '1/2-1/2', reason: 'threefold', check };
    if (this.pos.halfmove >= 100) return { over: true, result: '1/2-1/2', reason: 'fifty_move', check };
    return { over: false, result: null, reason: null, check };
  }

  get turn() { return this.pos.turn; }
  get fen() { return toFen(this.pos); }

  // ช่องปลายทางที่เดินได้จากช่องหนึ่ง (ใช้ไฮไลต์ฝั่ง Client)
  movesFrom(square) {
    if (!SQ_RE.test(square)) return [];
    const f = sqIndex(square);
    return [...new Set(legalMoves(this.pos).filter((m) => m.from === f).map((m) => sqName(m.to)))];
  }

  // เดินหมาก: ตรวจทุกอย่างที่นี่ ไม่เชื่อ Client
  move(from, to, promotion) {
    if (this.status.over) return { ok: false, error: 'GAME_OVER' };
    if (!SQ_RE.test(String(from)) || !SQ_RE.test(String(to))) return { ok: false, error: 'INVALID_SQUARE' };
    const f = sqIndex(from);
    const t = sqIndex(to);
    const cands = legalMoves(this.pos).filter((m) => m.from === f && m.to === t);
    if (!cands.length) return { ok: false, error: 'ILLEGAL_MOVE' };

    let m = cands[0];
    if (m.promotion) {
      const pr = String(promotion || '').toLowerCase();
      if (!pr) return { ok: false, error: 'PROMOTION_REQUIRED' };
      m = cands.find((x) => x.promotion === pr);
      if (!m) return { ok: false, error: 'ILLEGAL_MOVE' };
    }

    this.pos = applyMove(this.pos, m);
    this.keys.push(posKey(this.pos));
    const uci = from + to + (m.promotion || '');
    this.history.push(uci);
    this.status = this._evaluate();
    return { ok: true, uci, fen: this.fen, status: this.status };
  }
}

// นับจำนวนตำแหน่งที่เป็นไปได้ ใช้ทดสอบความถูกต้องของกติกา
function perft(pos, depth) {
  if (depth === 0) return 1;
  let n = 0;
  for (const m of legalMoves(pos)) n += depth === 1 ? 1 : perft(applyMove(pos, m), depth - 1);
  return n;
}

module.exports = { ChessGame, START_FEN, parseFen, toFen, legalMoves, perft, sqName, sqIndex };
