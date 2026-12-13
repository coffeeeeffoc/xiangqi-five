import { area, row, Action } from '../../../../platforms/creator-club/src/Layout';
import { clamp } from '../../../../platforms/creator-club/src/Paint';
import { label, sideName, canMove, TYPES, NAMES } from '../game.js';
import type { Game } from './Game';

function piece(g: Game, p: any, x: number, y: number, r: number, selected = false) {
  const v = g.c.v,
    red = p.side === 'red',
    color = red ? '#B52F21' : '#132E30';
  const jade = g.c.equip['皮肤'] === 'costume';
  v.dot(x, y + r * 0.14, r, '#563A25BD');
  if (jade) v.image(red ? 3 : 2, x, y, r * 2.21);
  else {
    v.dot(x, y + 1, r, '#9F582A', '#532E1E', 1);
    v.dot(x, y - 1, r * 0.96, '#F8D89B', '#66402B', 1);
    v.dot(x, y - 1, r * 0.83, '#FFE8B3', color, Math.max(0.85, r * 0.069));
    v.dot(x - 0.08 * r, y - r * 0.24, r * 0.67, '#FFF8D340');
  }
  if (selected) v.dot(x, y, r + 2.7, '', '#00776A', 2.7);
  v.text(
    label(p),
    x,
    y - 0.3,
    r * 1.22,
    jade ? (red ? '#FFF0AD' : '#0D332E') : color,
    r * 1.6,
    true,
  );
}
export function chessboard(g: Game) {
  const c = g.c,
    v = c.v,
    s = g.state,
    { w, h, t, wide } = v,
    cols = s.cols,
    rows = s.rows;
  // Keep edge labels outside even an occupied corner intersection.
  const pad = cols === 15 ? 26 : wide ? 31 : clamp(w * 0.094, 31, 40);
  const side = wide ? Math.min(w * 0.249, 245) : 0;
  const freeW = wide ? w - 2 * side - 8 : w - 18;
  const freeH = wide ? h - 15 : h - 225;
  const dist = Math.min((freeW - 2 * pad) / (cols - 1), (freeH - 2 * pad) / (rows - 1));
  const boardW = (cols - 1) * dist,
    boardH = (rows - 1) * dist;
  const top = wide ? (h - boardH) * 0.5 : Math.max(106 + pad, (h - boardH) * 0.46);
  const left = (w - boardW) / 2;
  const bottom = top + boardH;
  const radius = Math.min(26, dist * 0.454);
  const coord = (i: number) => ({
    x: left + (i % cols) * dist,
    y: top + Math.floor(i / cols) * dist,
  });
  g.positions = Array.from({ length: s.board.length }, (_, i) => coord(i));
  const dark = c.equip['主题'] === 'dusk';
  if (!wide) v.image(v.scene(c.equip['主题']), v.mid, h / 2, w, h);
  const x = left - pad,
    y = top - pad,
    fw = boardW + pad * 2,
    fh = boardH + pad * 2;
  const grain = dark ? '#264849' : '#E6B373',
    stroke = dark ? '#DDCCA0' : '#79421D';
  v.box(x, y + 5, fw, fh, '#3A2217B9', 11);
  v.box(x, y, fw, fh, '#84502A', 9, '#462D1D', 2);
  v.box(x + 3, y + 3, fw - 6, fh - 6, grain, 7, '#FFDF8A', 1.6);
  for (let i = 0; i < 25; i++) {
    const cy = y + 9 + ((i + 0.5) * (fh - 18)) / 25;
    const len = 0.17 + Math.abs(Math.sin(i * 0.67)) * 0.28;
    const lx = x + fw * 0.24,
      rx = x + fw * 0.73;
    v.line(lx - len * fw * 0.42, cy + 1, lx + len * fw * 0.5, cy - 1, '#FFF3BE35', 1.6);
    v.line(rx - len * fw * 0.39, cy + 8, rx + len * fw * 0.49, cy + 7, '#6D330F24', 0.9);
  }
  v.box(left - 4, top - 4, boardW + 8, boardH + 8, '', 0, stroke, 2.5);
  for (let col = 0; col < cols; col++) {
    const px = left + col * dist;
    v.box(px - 0.86, top, 1.72, boardH, stroke);
    v.text(String.fromCharCode(65 + col), px, top - pad + 10, 12, stroke, dist, true);
  }
  for (let r = 0; r < rows; r++) {
    const py = top + r * dist;
    v.box(left, py - 0.86, boardW, 1.72, stroke);
    v.text(r + 1, left - pad + 10, py, 12, stroke, pad * 0.72, true);
  }
  const star = cols === 15 ? [3, 7, 11] : [2, 6];
  for (const i of star)
    for (const j of cols === 15 ? star : [2, 7])
      v.dot(left + i * dist, top + j * dist, 2.9, stroke);
  const canAct = g.allowed && c.page === 'play';
  for (let i = 0; i < s.board.length; i++) {
    const { x, y } = g.positions[i],
      p = s.board[i];
    const can = g.selected >= 0 && canMove(s.board, g.selected, i, cols);
    if (p) piece(g, p, x, y, radius, i === g.selected);
    if (can) {
      if (p) v.dot(x, y, radius + 2, '', '#1BCC99', 3);
      else v.dot(x, y, dist * 0.15, '#0B775E', '#FDFFD3', 1.2);
    }
    if (i === g.last || i === g.target || i === g.pendingTo) {
      const color = i === g.last ? '#086854' : '#AF2118',
        a = dist * 0.47,
        z = a * 0.46;
      for (const px of [-a, a])
        for (const py of [-a, a]) {
          v.line(x + px, y + py, x + px - Math.sign(px) * z, y + py, color, 2);
          v.line(x + px, y + py, x + px, y + py - Math.sign(py) * z, color, 2);
        }
    }
    if (canAct)
      v.hit(
        '棋位-' + i,
        x - dist / 2,
        y - dist / 2,
        dist,
        dist,
        () => g.choose(i),
        (pos, end) => {
          const a = Math.round((pos.x - left) / dist),
            b = Math.round((pos.y - top) / dist);
          const on = a >= 0 && a < cols && b >= 0 && b < rows;
          if (!end) {
            g.pendingTo = on ? b * cols + a : -1;
            return;
          }
          g.pendingTo = -1;
          if (
            on &&
            p?.side === s.turn &&
            !s.pending &&
            i !== b * cols + a &&
            canMove(s.board, i, b * cols + a, cols)
          ) {
            g.selected = i;
            g.choose(b * cols + a);
          }
        },
      );
  }
  if (s.winningLine?.length > 1) {
    const first = g.positions[s.winningLine[0]],
      last = g.positions[s.winningLine[s.winningLine.length - 1]];
    v.line(first.x, first.y, last.x, last.y, '#FFEE6F', 4.5);
  }
  const title = g.task
    ? g.task.title
    : g.live
      ? '好友对弈  ·  ' + sideName(g.mySide)
      : g.computer
        ? '人机对弈'
        : '同机双人';
  const turn = sideName(s.turn) + '行棋  ·  第 ' + (s.ply + 1) + ' 手';
  const buttons: Action[] = [];
  if (g.task) {
    buttons.push(
      ['重试', () => g.restart(), 'light'],
      [g.hintNeedsAd ? '视频提示' : '提示', canAct ? () => g.hintMove() : null, 'hot', 12, '提示'],
    );
  } else {
    if (g.live) buttons.push(['表情', () => c.go('emotes'), 'light', 5]);
    else
      buttons.push([
        g.computer && !s.freeUndoUsed ? '悔棋 · 免费' : '悔棋',
        g.canUndo() ? () => g.undo() : null,
        'light',
        -1,
        '悔棋',
      ]);
    if (!g.live)
      buttons.push([
        g.hintNeedsAd ? '视频提示' : '提示',
        canAct ? () => g.hintMove() : null,
        'quiet',
        -1,
        '提示',
      ]);
    else
      buttons.push([
        '认输',
        () =>
          c.confirm('认输', '结束当前棋局，对方获胜。', '认输', () =>
            c.net.action({ type: 'resign' }),
          ),
        'quiet',
      ]);
    buttons.push([
      s.pending ? '已抽 ' + label(s.pending) : '抽子',
      canAct && !s.pending && g.count ? () => g.apply({ type: 'draw' }) : null,
      'hot',
      -1,
      '抽子',
    ]);
  }
  const head = wide ? area(10, 11, side - 18, h - 22) : area(14, 13, w - 28, Math.min(81, y - 23));
  v.panel(head.x, head.y, head.w, head.h, t.panel, 8);
  const hx = wide ? head.cx : head.cx - 6;
  v.image(
    s.turn === 'red' ? 0 : 1,
    wide ? hx : head.x + 35,
    wide ? head.y + 51 : head.y + head.h / 2,
    wide ? 81 : Math.min(head.h - 4, 61),
  );
  v.text(
    title,
    hx,
    wide ? head.y + 116 : head.y + head.h * 0.33,
    20,
    t.ink,
    wide ? head.w - 8 : head.w - 126,
    true,
  );
  v.text(
    turn,
    hx,
    wide ? head.y + 150 : head.y + head.h * 0.71,
    15,
    t.sub,
    wide ? head.w - 8 : head.w - 127,
  );
  v.pause(wide ? w - side / 2 : w - 47, wide ? 40 : head.y + head.h * 0.5, 46, () => c.pause());
  const description = wide
    ? area(head.x + 10, head.y + 175, head.w - 20, head.h - 181)
    : area(16, bottom + pad + 14, w - 32, h - (bottom + pad + 14) - 83);

  if (!wide) v.panel(description.x, description.y, description.w, description.h, t.panel, 8);
  const sub = description;
  const ih = wide
    ? Math.min(sub.h, 123)
    : g.task
      ? sub.h
      : Math.min(sub.h >= 87 ? sub.h - 39 : sub.h, 92);
  const rowsText = clamp(Math.floor((ih - 4) / 21), 1, 3);
  const text = g.subtitle;
  const maxRows = Math.min(rowsText, Math.max(1, Math.ceil((text.length * 15) / (sub.w - 23))));
  const ty = sub.y + (ih - (maxRows - 1) * 21) / 2;
  v.paragraph(text, sub.cx, ty, sub.w - 23, 15, rowsText, t.ink, true);
  if (!g.task && !wide && sub.h >= 87) {
    v.box(sub.x + 8, sub.bottom - 39, sub.w - 16, 32, t.soft, 6);
    const names = NAMES[s.turn],
      pool = s.pools?.[s.turn];
    const slot = (sub.w - 12) / TYPES.length;
    TYPES.forEach((tp, i) => {
      const num = pool ? pool.filter((p) => p === tp).length : s.poolCounts[s.turn][tp];
      const px = sub.x + 7 + (i + 0.5) * slot;
      v.text(names[i] + ' ' + num, px, sub.bottom - 23, 14, num ? t.ink : t.sub, slot - 1, true);
    });
  }
  if (!wide) row(v, area(15, 0, w - 30, 54), h - 69, buttons, 54, 8, 16);
  else
    buttons.forEach((a, i) =>
      row(v, area(w - side + 10, 0, side - 19, 50), h - 10 - (buttons.length - i) * 61, [a], 53),
    );
}
