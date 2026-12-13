import type { Club } from '../../../../platforms/creator-club/src/Club';
import { legacy, copy } from '../../../../platforms/creator-club/src/Host';
import { Action, area, cards, header, row } from '../../../../platforms/creator-club/src/Layout';
import {
  newGame,
  canMove,
  draw,
  deploy,
  deployDirectly,
  move,
  resign,
  label,
  sideName,
} from '../game.js';
import {
  CHALLENGES,
  CHALLENGE_SAVE_KEY,
  createChallengeState,
  challengeReply,
  challengeOutcome,
  decodeChallengeProgress,
} from '../challenges.js';
import { searchPositionAsync, applyComputerAction, explainHint } from '../computer.js';
import {
  encodeGame,
  decodeGame,
  SAVE_KEY,
  undoComputerTurn,
  canUndoComputerTurn,
} from '../local-game.js';
import { chessboard } from './Board';

const difficulties = { practice: '入门', standard: '进阶', hard: '高手' };
const cell = (n: number, cols: number) =>
  String.fromCharCode(65 + (n % cols)) + (Math.floor(n / cols) + 1);
import {
  validateTapProgress,
  mergeTapProgress,
  tapProgressSummary,
  tapProgressScore,
} from '../tap-save.js';
export class Game {
  readonly tapPort = {
    validate: validateTapProgress,
    summary: tapProgressSummary,
    score: tapProgressScore,
  };
  exportProgress() {
    const data = this.c.data.chess;
    return validateTapProgress({ local: data.file, progress: data.progress });
  }
  restoreProgress(data: any) {
    const merged = mergeTapProgress(this.exportProgress(), data);
    const local = this.c.data.chess;
    local.progress = merged.progress;
    if (merged.local) {
      const snapshot = decodeGame(merged.local);
      if (snapshot && !snapshot.state.result) {
        local.file = merged.local;
        this.difficulty = local.difficulty = snapshot.difficulty;
        this.boardType = local.mode = snapshot.state.mode;
      }
    }
    CHALLENGES.forEach((def, i) => {
      const record = merged.progress[def.id];
      if (record?.stars) this.c.data.clears['tactics/' + (i + 1)] = record.stars;
    });
  }

  id = 'xiangqi-five';
  style = 'chess' as const;
  title = '象五子棋';
  c: Club;
  modes = [
    {
      id: 'tactics',
      name: '战术题',
      title: '连五棋谱',
      count: CHALLENGES.length,
      rank: true,
      hint: '用红方走出解法，独立完成可获两星。',
    },
  ];
  duels = [{ id: 'xiangqi', name: '九路棋盘' }];
  help = [
    [
      '胜负看连五',
      '五枚同色棋子在横、竖、斜任一方向相连即可获胜。不同棋种可以连成一线，吃将不会直接获胜。',
    ],
    [
      '抽子与上场',
      '点空位可随机抽一枚子直接上场。也能先抽子看明牌，此时必须选空位放下，不能改走其他棋子。',
    ],
    [
      '移子与吃子',
      '点己方棋子，绿色标记是能到的位置。再次点击取消。车沿直线走，炮隔一枚吃子，马走日、象走田，蹩腿或塞象眼时不能走。',
    ],
    ['棋盘没有河界', '士斜走一格，帅、将、兵、卒沿直线走一格。各棋种不受九宫限制。'],
    [
      '悔棋和提示',
      '与电脑对局可悔棋，第一次免费。已经抽出的棋子仍要上场。战术题使用提示可得一星，成绩不计榜。',
    ],
    [
      '双人对局',
      '同机可用九路或十五路棋盘。在线房间中红方先行，服务器决定抽子结果。联机不允许悔棋或使用提示。',
    ],
  ];
  state: any;
  live = false;
  task: any = null;
  number = 1;
  difficulty = 'standard';
  boardType = 'xiangqi';
  computer = false;
  mySide = 'red';
  selected = -1;
  last = -1;
  target = -1;
  hint = '';
  hintPly = -1;
  thinking = false;
  assisted = false;
  botTimer = 0;
  private token = 0;
  private stage = 0;
  positions: any[] = [];
  pendingTo = -1;
  constructor(c: Club) {
    this.c = c;
  }
  init() {
    const d = this.c.data;
    if (!d.chess) {
      const file = legacy(SAVE_KEY);
      const restored = decodeGame(file);
      const progress = decodeChallengeProgress(legacy(CHALLENGE_SAVE_KEY));
      for (const [i, def] of CHALLENGES.entries())
        if (progress[def.id]?.stars) d.clears['tactics/' + (i + 1)] = progress[def.id].stars;
      d.chess = {
        file: restored && !restored.state.result ? file : null,
        progress,
        difficulty: restored?.difficulty || 'standard',
        mode: restored?.state?.mode || 'xiangqi',
      };
      this.c.save.write();
    }
    this.difficulty = d.chess.difficulty || 'standard';
    this.boardType = d.chess.mode || 'xiangqi';
  }
  get saved() {
    return !this.c.trial && !!this.c.data.chess.file;
  }
  get allowed() {
    return (
      !this.state?.result &&
      !this.thinking &&
      (!this.live || !this.c.net.roomBusy) &&
      ((!this.computer && !this.live && !this.task) || this.state.turn === this.mySide)
    );
  }
  get count() {
    const s = this.state;
    return s.pools
      ? s.pools[s.turn].length
      : Object.values(s.poolCounts[s.turn]).reduce((sum: number, n: number) => sum + n, 0);
  }
  get subtitle() {
    const s = this.state;
    if (this.thinking)
      return this.task ? '对方正在应手…' : s.turn === 'black' ? '电脑思考中…' : '正在推演…';
    if (this.hint) return this.hint;
    if (this.task) return this.task.description;
    if (this.live && s.turn !== this.mySide) return '等待对手落子';
    if (s.pending) return '已抽到「' + label(s.pending) + '」，请选择空位';
    if (this.selected >= 0) return '选择标出的交点，移动或吃子';
    return this.count ? '点空位直接上场，或选择己方棋子' : '点选己方棋子，移动或吃子';
  }
  sharePuzzle() {
    return this.task && !this.live ? { challenge: this.task.id } : null;
  }
  resolvePuzzle(q: Record<string, string>) {
    if (q.level || q.mode || !q.challenge) return;
    const level = CHALLENGES.findIndex((item) => item.id === q.challenge) + 1;
    if (level) return { mode: 'tactics', level, start: () => this.start('tactics', level) };
  }
  mainLabel() {
    return this.saved ? '继续对弈' : '开始对弈';
  }
  primary() {
    if (this.saved) this.resume();
    else this.c.open('setup');
  }
  stars(_mode: string, i: number) {
    return this.c.data.clears['tactics/' + i] || 0;
  }
  unlocked(_mode: string, _level: number) {
    return true;
  }
  levelName(_mode: string, i: number) {
    return CHALLENGES[i - 1]?.title;
  }
  private reset() {
    this.stop();
    this.hintPly = -1;
    this.task = null;
    this.live = false;
    this.selected = -1;
    this.last = -1;
    this.target = -1;
    this.mySide = 'red';
    this.hint = '';
    this.assisted = false;
  }
  start(_mode: string, level: number) {
    this.reset();
    this.number = level;
    this.task = CHALLENGES[level - 1];
    this.computer = false;
    this.state = createChallengeState(this.task.id);
    this.c.begin('tactics', level, true);
  }
  private begin(computer: boolean) {
    this.reset();
    this.computer = computer;
    this.state = newGame(this.boardType);
    this.c.begin(this.boardType, 0, false);
    this.persist();
  }
  private fresh(computer: boolean) {
    if (this.saved)
      this.c.confirm('开始新局', '新的本地棋局会替换当前未完成的对弈。', '开始新局', () =>
        this.begin(computer),
      );
    else this.begin(computer);
  }
  resume() {
    const data = this.c.data.chess;
    const game = decodeGame(data.file);
    if (!game || game.state.result) {
      data.file = null;
      this.c.save.write();
      this.c.open('setup');
      return;
    }
    this.reset();
    this.state = game.state;
    this.computer = game.opponent === 'computer';
    this.boardType = this.state.mode;
    this.difficulty = game.difficulty;
    this.last = this.state.history[this.state.history.length - 1]?.to ?? -1;
    this.c.begin(this.boardType, 0, false);
  }
  restart() {
    if (this.live) return;
    if (this.task) this.start('tactics', this.number);
    else this.begin(this.computer);
  }
  canNext() {
    return !!this.task && this.c.result?.won && this.number < CHALLENGES.length;
  }
  next() {
    this.start('tactics', this.number + 1);
  }
  after(): Action | null {
    return this.task && !this.c.result?.won
      ? [
          '查看解法',
          () => this.c.confirm('棋谱解法', this.task.explanation, '再试一次', () => this.restart()),
          'quiet',
        ]
      : null;
  }
  cancel() {
    this.pendingTo = -1;
  }
  stop() {
    this.token++;
    this.thinking = false;
    this.botTimer = 0.38;
    this.cancel();
  }
  private persist() {
    if (this.task || this.live || this.c.trial) return;
    const data = this.c.data.chess;
    data.file = this.state.result
      ? null
      : encodeGame(this.state, this.computer ? 'computer' : 'local', this.difficulty);
    data.mode = this.boardType;
    data.difficulty = this.difficulty;
    this.c.save.write();
  }
  private feedback(pos: number, capture = false) {
    this.pendingTo = -1;
    this.hintPly = -1;
    this.selected = -1;
    this.last = pos;
    this.target = -1;
    this.hint = '';
    const p = this.positions[pos];
    if (p) this.c.pulse(p.x, p.y, capture);
    this.botTimer = 0.42;
    this.c.refresh();
  }
  private changed(to: number, captured = false) {
    this.feedback(to, captured);
    this.persist();
    const c = this.c,
      s = this.state;
    if (this.task) {
      const status = challengeOutcome(this.task.id, s);
      if (status === 'playing') return;
      const win = status === 'solved',
        stars = win ? (this.assisted ? 1 : 2) : 0;
      if (!c.trial) {
        const progress = c.data.chess.progress,
          old = progress[this.task.id] || {};
        progress[this.task.id] = {
          stars: Math.max(stars, old.stars || 0),
          attempts: (old.attempts || 0) + 1,
        };
        c.save.write();
      }
      c.finish(
        win,
        win ? '破局成功' : '再推演一步',
        win ? this.task.explanation : '未达成棋谱目标，可重试或查看解法。',
        stars,
      );
      return;
    }
    if (s.result) {
      const won = s.result !== 'draw' && (!this.computer || s.result === 'red');
      c.finish(
        won,
        s.result === 'draw' ? '和棋' : sideName(s.result) + '获胜',
        s.ply +
          ' 手 · ' +
          (s.resigned ? '对手认输' : s.result === 'draw' ? '无合法行动' : '五子连线'),
      );
    }
  }
  choose(to: number) {
    const s = this.state;
    if (!this.allowed || this.c.page !== 'play' || to < 0 || to >= s.board.length) return;
    const piece = s.board[to];
    if (s.pending) {
      if (piece) {
        this.c.toast('抽出的棋子要放在空位');
        return;
      }
      this.apply({ type: 'deploy', to });
      return;
    }
    if (piece?.side === s.turn) {
      this.pendingTo = -1;
      this.selected = to === this.selected ? -1 : to;
      this.target = -1;
      this.hint = '';
      this.c.refresh();
      return;
    }
    if (this.selected >= 0) {
      if (!canMove(s.board, this.selected, to, s.cols)) {
        this.c.toast('这里走不到，点己方棋子可重新选择');
        return;
      }
      this.apply({ type: 'move', from: this.selected, to });
      return;
    }
    if (this.task || piece || !this.count) {
      this.c.toast('请先选一枚己方棋子');
      return;
    }
    if (s.cols === 15 && this.pendingTo !== to) {
      this.pendingTo = to;
      this.hint = '再点 ' + cell(to, s.cols) + ' 确认落子';
      this.c.refresh();
      return;
    }
    this.pendingTo = -1;
    this.apply({ type: 'deploy-directly', to });
  }
  apply(action: any) {
    if (!this.allowed) return;
    const { type, from, to } = action,
      s = this.state;
    if (this.live) {
      this.c.net.action(action);
      return;
    }
    const capture = !!s.board[to];
    try {
      if (type === 'draw') {
        draw(s);
        this.pendingTo = -1;
        this.hint = '';
        this.selected = -1;
        this.target = -1;
        this.persist();
        this.c.sound('move');
        this.c.refresh();
        return;
      }
      if (type === 'deploy-directly') deployDirectly(s, to);
      else if (type === 'deploy') deploy(s, to);
      else if (type === 'move') move(s, from, to);
      else return;
      if (this.task) this.c.attempt?.frames.push({ from, to });
      this.changed(to, capture);
    } catch (e) {
      this.c.toast(e.message);
    }
  }
  online(room: any, start: boolean) {
    const s = room.state;
    if (!s) return;
    if (start || !this.live) {
      this.reset();
      this.live = true;
      this.computer = false;
      this.mySide = room.you === 0 ? 'red' : 'black';
    } else if (this.state.ply !== s.ply || !!s.pending !== !!this.state.pending) {
      const idx = s.board.findIndex(
        (p, i) =>
          p && (this.state.board[i]?.type !== p.type || this.state.board[i]?.side !== p.side),
      );
      this.feedback(idx, !!this.state.board[idx]);
    }
    this.state = s;
    this.c.refresh();
  }
  canUndo() {
    if (this.live || this.task || !this.state || this.thinking || this.state.result) return false;
    return this.computer
      ? canUndoComputerTurn(this.state)
      : this.state.ply > 0 && !this.state.pending;
  }
  undo() {
    if (!this.canUndo()) return;
    const s = this.state,
      c = this.c;
    const action = () => {
      if (s !== this.state) return;
      const event = s.history[s.history.length - 1];
      const prev = this.computer
        ? undoComputerTurn(s)
        : decodeGame(
            JSON.stringify({
              version: 1,
              mode: s.mode,
              opponent: 'local',
              difficulty: this.difficulty,
              history: s.history.slice(0, -1),
              freeUndoUsed: true,
              pending: event.action === 'deploy' ? event.piece : null,
            }),
          )?.state;
      if (!prev) {
        c.toast('无法退回此步');
        return;
      }
      this.state = prev;
      this.feedback(prev.history[prev.history.length - 1]?.to ?? -1);
      this.persist();
      c.toast('已退回，抽到的棋子保持不变');
    };
    if (this.computer && s.freeUndoUsed && c.ads && !c.trial)
      c.confirm('再次悔棋', '完整观看激励视频，可退回自己的上一步。', '观看视频', () =>
        c.reward('undo', action),
      );
    else action();
  }

  get hintNeedsAd() {
    return (
      this.c.ads && !this.c.trial && (this.task ? !this.assisted : this.hintPly !== this.state.ply)
    );
  }
  hintMove() {
    if (!this.allowed || this.live) return;
    const run = () => {
      if (this.task) {
        this.hint =
          this.state.ply >= 2 && this.task.replyHint ? this.task.replyHint : this.task.hint;
        this.assisted = true;
        this.c.assist();
        this.c.refresh();
      } else {
        this.hintPly = this.state.ply;
        void this.think(true);
      }
    };
    if (this.hintNeedsAd)
      this.c.confirm(
        '查看提示',
        '完成一段激励视频后，获得当前局面的一次走法提示。',
        '观看视频',
        () => this.c.reward('hint', run),
      );
    else run();
  }
  async think(advice = false) {
    const s = this.state,
      c = this.c,
      token = ++this.token;
    const cancelled = () => token !== this.token || c.frozen || c.closed || s !== this.state;
    this.thinking = true;
    c.refresh();
    try {
      const result = await searchPositionAsync(copy(s), advice ? 'hint' : this.difficulty, {
        isCancelled: cancelled,
      });
      if (cancelled() || !result) return;
      if (advice) {
        const hint = explainHint(s, result);
        if (!hint) {
          c.toast('还没有找到明确建议');
          return;
        }
        this.target = hint.action.to;
        this.selected = hint.action.from ?? -1;
        this.hint = hint.text;
      } else if (result.action) {
        const a = result.action,
          capture = !!s.board[a.to];
        applyComputerAction(s, a);
        this.changed(a.to ?? -1, capture);
      }
    } catch (e) {
      if (!cancelled()) {
        c.toast('推演中断，请重新选择');
        this.botTimer = 0.7;
      }
    } finally {
      if (token === this.token) this.thinking = false;
      c.refresh();
    }
  }
  tick(dt: number) {
    const s = this.state;
    if (
      this.live ||
      this.thinking ||
      !s ||
      s.result ||
      s.turn !== 'black' ||
      (!this.task && !this.computer)
    )
      return;
    this.botTimer -= dt;
    if (this.botTimer > 0) return;
    if (this.task) {
      const action = challengeReply(this.task.id, s);
      if (action) {
        const capture = !!s.board[action.to];
        move(s, action.from, action.to);
        this.changed(action.to, capture);
      }
    } else void this.think();
  }
  setup() {
    const c = this.c,
      v = c.v,
      t = v.t,
      b = header(c, '开始对弈', 2, ['战术题', () => c.open('levels'), 'accent']);
    const wide = v.wide;
    const settings = wide ? area(b.x, b.y, b.w * 0.55, b.h) : b;
    const info = wide ? area(b.x + b.w * 0.59, b.y, b.w * 0.41, b.h) : b;
    let y = settings.y + 2;
    if (!wide) {
      const size = Math.min(134, b.h * 0.22);
      v.image(0, b.cx - size * 0.56, y + size * 0.47, size);
      v.image(1, b.cx + size * 0.56, y + size * 0.47, size);
      y += size + 15;
    }
    v.text('棋盘', settings.x, y + 10, 16, t.ink, settings.w, true, 'left');
    y += 27;
    row(
      v,
      settings,
      y,
      [
        [
          '九路  9×10',
          () => {
            this.boardType = 'xiangqi';
            c.refresh();
          },
          this.boardType === 'xiangqi' ? 'hot' : 'light',
        ],
        [
          '十五路  15×15',
          () => {
            this.boardType = 'gomoku';
            c.refresh();
          },
          this.boardType === 'gomoku' ? 'hot' : 'light',
        ],
      ],
      49,
    );
    y += wide ? 55 : 71;
    v.text('电脑棋力', settings.x, y + 10, 16, t.ink, settings.w, true, 'left');
    y += 27;
    row(
      v,
      settings,
      y,
      Object.entries(difficulties).map(([key, name]) => [
        name,
        () => {
          this.difficulty = key;
          c.refresh();
        },
        key === this.difficulty ? 'accent' : 'light',
      ]),
      49,
    );
    const bottom = info.bottom;
    if (wide) {
      row(v, info, bottom - 54, [['同机双人', () => this.fresh(false), 'accent']], 50);
      row(v, info, bottom - 111, [['人机对战', () => this.fresh(true), 'hot']], 50);
      if (this.saved) row(v, info, bottom - 168, [['继续棋局', () => this.resume()]], 50);
    } else {
      const remaining = bottom - y - 60;
      if (remaining > 154)
        v.paragraph(
          '空盘红先。抽子上场或移动己方棋子，横、竖、斜任意五枚同色相连即胜。',
          b.x,
          y + 86,
          b.w,
          15,
          3,
        );
      if (this.saved) row(v, b, bottom - 117, [['继续棋局', () => this.resume(), 'quiet']], 49);
      row(
        v,
        b,
        bottom - 58,
        [
          ['人机对战', () => this.fresh(true), 'hot'],
          ['同机双人', () => this.fresh(false), 'accent'],
        ],
        56,
      );
    }
  }
  draw() {
    if (this.state) chessboard(this);
  }
  snapshot() {
    const s = this.state;
    return {
      mode: s?.mode,
      number: this.number,
      task: this.task?.id,
      turn: s?.turn,
      ply: s?.ply,
      pending: s?.pending,
      selected: this.selected,
      thinking: this.thinking,
      opponent: this.computer ? 'computer' : this.live ? 'online' : 'local',
      mySide: this.mySide,
      marks: s?.board.map((p, i) => (p ? i + '-' + p.side + '-' + p.type : null)).filter(Boolean),
      points: this.positions,
    };
  }
}
