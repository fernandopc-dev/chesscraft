// Wrapper do Stockfish: uma única instância reutilizada durante toda a sessão.
// Fila serializada de análises, MultiPV e ajuste de força por rating.

// Stockfish 10 (asm.js, GPLv3) embutido no próprio app: funciona offline e
// não depende de nenhum servidor ou CDN.
import STOCKFISH_SRC from '../vendor/stockfish.js?raw';

export function eloToSkill(elo) {
  if (elo >= 2400) return 20;
  if (elo >= 2200) return 18;
  if (elo >= 2000) return 16;
  if (elo >= 1800) return 14;
  if (elo >= 1600) return 12;
  if (elo >= 1400) return 9;
  if (elo >= 1200) return 6;
  if (elo >= 1000) return 3;
  return 1;
}

export function depthForElo(elo) {
  if (elo >= 2400) return 16;
  if (elo >= 2000) return 14;
  if (elo >= 1600) return 12;
  if (elo >= 1200) return 11;
  if (elo >= 1000) return 9;
  return 8;
}

class Engine {
  constructor() {
    this.worker = null;
    this.ready = false;
    this.failed = false;
    this.supportsElo = false;
    this.queue = [];
    this.active = null;
    this._appliedStrengthKey = '';
    this._readyWaiters = [];
    this._start();
  }

  _start() {
    try {
      const blob = new Blob([STOCKFISH_SRC], { type: 'application/javascript' });
      this.url = URL.createObjectURL(blob);
      this.worker = new Worker(this.url);
      this.worker.onmessage = (e) => this._onMsg(typeof e.data === 'string' ? e.data : String(e.data));
      this.worker.onerror = () => { this.failed = true; this._failAll(); };
      this._send('uci');
    } catch (err) {
      this.failed = true;
    }
  }

  _send(cmd) { if (this.worker) try { this.worker.postMessage(cmd); } catch (_) {} }

  _failAll() {
    if (this.active) { this.active.reject(new Error('engine')); this.active = null; }
    const q = this.queue.splice(0);
    q.forEach((j) => j.reject(new Error('engine')));
  }

  onReady(cb) {
    if (this.ready) cb();
    else if (this.failed) cb();
    else this._readyWaiters.push(cb);
  }

  _onMsg(line) {
    if (line.includes('UCI_Elo')) this.supportsElo = true;
    if (line.includes('uciok')) { this._send('isready'); return; }
    if (line.includes('readyok')) {
      if (!this.ready) {
        this.ready = true;
        this._readyWaiters.splice(0).forEach((cb) => cb());
        this._next();
      }
      return;
    }
    if (!this.active) return;
    if (line.startsWith('info ')) {
      this._parseInfo(line);
    } else if (line.startsWith('bestmove')) {
      const bm = line.split(/\s+/)[1];
      this._finish(bm);
    }
  }

  _parseInfo(line) {
    if (!line.includes(' pv ')) return;
    const dm = line.match(/ depth (\d+)/);
    const mp = line.match(/ multipv (\d+)/);
    const sc = line.match(/ score (cp|mate) (-?\d+)/);
    const pv = line.match(/ pv (.+)$/);
    if (!sc || !pv) return;
    const rank = mp ? Number(mp[1]) : 1;
    const depth = dm ? Number(dm[1]) : 0;
    const moves = pv[1].trim().split(/\s+/);
    const prev = this.active.lines[rank];
    if (!prev || depth >= prev.depth) {
      this.active.lines[rank] = {
        depth,
        cp: sc[1] === 'cp' ? Number(sc[2]) : null,
        mate: sc[1] === 'mate' ? Number(sc[2]) : null,
        uci: moves[0],
        pv: moves,
      };
    }
  }

  _finish(bestmove) {
    const job = this.active;
    this.active = null;
    if (job.timer) clearTimeout(job.timer);
    const lines = Object.keys(job.lines)
      .map((k) => ({ rank: Number(k), ...job.lines[k] }))
      .sort((a, b) => a.rank - b.rank);
    job.resolve({ bestmove, lines });
    this._next();
  }

  _applyStrength(opts) {
    const key = opts.full ? 'full' : 'elo:' + opts.elo;
    if (key === this._appliedStrengthKey) return;
    this._appliedStrengthKey = key;
    if (opts.full) {
      this._send('setoption name UCI_LimitStrength value false');
      this._send('setoption name Skill Level value 20');
      return;
    }
    const elo = opts.elo || 1200;
    if (this.supportsElo && elo >= 1320) {
      this._send('setoption name UCI_LimitStrength value true');
      this._send('setoption name UCI_Elo value ' + Math.min(2850, Math.max(1320, elo)));
    } else {
      this._send('setoption name UCI_LimitStrength value false');
      this._send('setoption name Skill Level value ' + eloToSkill(elo));
    }
  }

  _next() {
    if (this.active || !this.ready || !this.queue.length) return;
    const job = this.queue.shift();
    this.active = job;
    job.lines = {};
    const mpv = job.opts.multipv || 1;
    this._send('setoption name MultiPV value ' + mpv);
    this._applyStrength(job.opts);
    this._send('position fen ' + job.fen);
    this._send('go depth ' + (job.opts.depth || 12));
    job.timer = setTimeout(() => {
      if (this.active === job) { this._send('stop'); }
    }, job.opts.timeout || 15000);
  }

  analyze(fen, opts = {}) {
    if (this.failed) return Promise.reject(new Error('engine'));
    return new Promise((resolve, reject) => {
      this.queue.push({ fen, opts, resolve, reject });
      this._next();
    });
  }
}

let instance = null;
export function getEngine() {
  if (!instance) instance = new Engine();
  return instance;
}
