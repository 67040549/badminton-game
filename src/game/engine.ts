import { sound } from './sound';
import {
  CalloutText,
  COURT_FLOOR_Y,
  COURT_LEFT,
  COURT_RIGHT,
  Difficulty,
  DIFFICULTY_PROFILES,
  GameHudSnapshot,
  MatchStats,
  NET_HALF_WIDTH,
  NET_TOP_Y,
  NET_X,
  OpponentInfo,
  Particle,
  PLAYER_GRAVITY,
  PLAYER_JUMP_VELOCITY,
  PLAYER_SPEED,
  PlayerEntity,
  ShuttleEntity,
  Side,
  TARGET_SCORE,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './types';

// Tuned feather-shuttle drag physics (exact analytical solver)
const DRAG = 1.28;
const GRAVITY = 780;
const TERM_VY = GRAVITY / DRAG;

interface InputState {
  left: boolean;
  right: boolean;
  jumpPressed: boolean;
  hitPressed: boolean;
}

export interface EngineCallbacks {
  onHudUpdate: (snapshot: GameHudSnapshot) => void;
  onMatchEnd: (winner: Side, playerScore: number, aiScore: number, stats: MatchStats) => void;
}

export class BadmintonEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;

  private difficulty: Difficulty = 'medium';
  private opponent: OpponentInfo = {
    name: 'น้องต้นกล้า',
    jersey: '#ef4444',
    accent: '#fca5a5',
    band: '#fef08a',
  };
  private playerName = 'ผู้เล่น';

  private rafId: number | null = null;
  private lastTimestamp = 0;
  private elapsed = 0;
  private running = false;
  private paused = false;

  private hitstopTimer = 0;
  private screenShake = 0;
  private pointDelayTimer = 0;
  private aiServeTimer = 0;

  private playerScore = 0;
  private aiScore = 0;
  private server: Side = 'player';
  private lastPointWinner: Side | null = null;
  private lastShotLabel = '';
  private phaseNotice = '';
  private winner: Side | null = null;
  private stats: MatchStats;

  private player: PlayerEntity;
  private ai: PlayerEntity;
  private shuttle: ShuttleEntity;
  private particles: Particle[] = [];
  private callouts: CalloutText[] = [];

  private input: InputState = {
    left: false,
    right: false,
    jumpPressed: false,
    hitPressed: false,
  };

  private hudSyncTimer = 0;
  private dpr = 1;

  constructor(canvas: HTMLCanvasElement, callbacks: EngineCallbacks) {
    this.canvas = canvas;
    const context = canvas.getContext('2d');
    if (!context) {
      throw new Error('Could not acquire 2D canvas context');
    }
    this.ctx = context;
    this.callbacks = callbacks;

    this.stats = this.createEmptyStats();
    this.player = this.createPlayer('player');
    this.ai = this.createPlayer('ai');
    this.shuttle = this.createShuttle();

    this.resize();
    this.render();
  }

  private createEmptyStats(): MatchStats {
    return {
      playerHits: 0,
      playerSmashes: 0,
      playerMisses: 0,
      aiHits: 0,
      currentRally: 0,
      longestRally: 0,
      startedAt: Date.now(),
    };
  }

  private createPlayer(side: Side): PlayerEntity {
    return {
      side,
      x: side === 'player' ? 270 : WORLD_WIDTH - 270,
      y: COURT_FLOOR_Y,
      vx: 0,
      vy: 0,
      facing: side === 'player' ? 1 : -1,
      grounded: true,
      swingTimer: 0,
      swingDuration: 0.24,
      swingCooldown: 0,
      swingType: 'clear',
      runCycle: 0,
      aiTargetX: WORLD_WIDTH - 270,
      aiReactionTimer: 0,
      aiShouldJump: false,
      aiHitCooldown: 0,
      hitFlash: 0,
    };
  }

  private createShuttle(): ShuttleEntity {
    return {
      x: 310,
      y: COURT_FLOOR_Y - 72,
      vx: 0,
      vy: 0,
      angle: 0,
      active: false,
      inFlight: false,
      lastHitter: null,
      isSmash: false,
      hitBySideThisCrossing: null,
      netClipped: false,
      trail: [],
    };
  }

  public resize(): void {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const rect = parent.getBoundingClientRect();
    if (rect.width === 0 || rect.height === 0) return;

    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(rect.width * this.dpr);
    this.canvas.height = Math.round(rect.height * this.dpr);
    this.render();
  }

  public configureMatch(
    playerName: string,
    difficulty: Difficulty,
    opponent: OpponentInfo,
    initialServer: Side
  ): void {
    this.playerName = playerName;
    this.difficulty = difficulty;
    this.opponent = opponent;
    this.server = initialServer;
    this.playerScore = 0;
    this.aiScore = 0;
    this.lastPointWinner = null;
    this.lastShotLabel = '';
    this.winner = null;
    this.stats = this.createEmptyStats();
    this.particles = [];
    this.callouts = [];
    this.hitstopTimer = 0;
    this.screenShake = 0;
    this.pointDelayTimer = 0;
    this.paused = false;

    this.player = this.createPlayer('player');
    this.ai = this.createPlayer('ai');
    this.prepareServe(initialServer);
    this.emitHud();
    this.render();
  }

  public startLoop(): void {
    if (this.running) return;
    this.running = true;
    this.paused = false;
    this.lastTimestamp = performance.now();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public stopLoop(): void {
    this.running = false;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTimestamp = performance.now();
    }
  }

  public setMoveLeft(active: boolean): void {
    this.input.left = active;
  }

  public setMoveRight(active: boolean): void {
    this.input.right = active;
  }

  public triggerJump(): void {
    if (!this.running || this.paused || this.winner) return;
    sound.unlock();
    this.input.jumpPressed = true;
  }

  public triggerHit(): void {
    if (!this.running || this.paused || this.winner) return;
    sound.unlock();
    this.input.hitPressed = true;
  }

  public resetInput(): void {
    this.input.left = false;
    this.input.right = false;
    this.input.jumpPressed = false;
    this.input.hitPressed = false;
  }

  private prepareServe(server: Side): void {
    this.server = server;
    this.shuttle.active = false;
    this.shuttle.inFlight = false;
    this.shuttle.isSmash = false;
    this.shuttle.netClipped = false;
    this.shuttle.lastHitter = null;
    this.shuttle.hitBySideThisCrossing = null;
    this.shuttle.trail = [];
    this.stats.currentRally = 0;

    // Gentle reset positions closer to ready stance
    this.player.x = 290;
    this.player.y = COURT_FLOOR_Y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.grounded = true;

    this.ai.x = WORLD_WIDTH - 290;
    this.ai.y = COURT_FLOOR_Y;
    this.ai.vx = 0;
    this.ai.vy = 0;
    this.ai.grounded = true;
    this.ai.aiTargetX = WORLD_WIDTH - 290;
    this.ai.aiHitCooldown = 0;

    this.attachShuttleToServer();

    if (server === 'player') {
      this.phaseNotice = 'ตาคุณเสิร์ฟ! กด ตีลูก (Space)';
    } else {
      this.phaseNotice = `${this.opponent.name} กำลังเสิร์ฟ...`;
      this.aiServeTimer = 0.95;
    }
  }

  private attachShuttleToServer(): void {
    if (this.server === 'player') {
      this.shuttle.x = this.player.x + 36;
      this.shuttle.y = this.player.y - 68;
      this.shuttle.angle = -0.35;
    } else {
      this.shuttle.x = this.ai.x - 36;
      this.shuttle.y = this.ai.y - 68;
      this.shuttle.angle = Math.PI + 0.35;
    }
  }

  private loop = (timestamp: number): void => {
    if (!this.running) return;
    const rawDt = (timestamp - this.lastTimestamp) / 1000;
    this.lastTimestamp = timestamp;
    const dt = Math.min(rawDt, 0.045);

    if (!this.paused) {
      this.update(dt);
    }
    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.elapsed += dt;

    if (this.screenShake > 0) {
      this.screenShake = Math.max(0, this.screenShake - dt * 28);
    }

    // Always update particles and floating callouts smoothly
    this.updateParticles(dt);
    this.updateCallouts(dt);

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt;
      return;
    }

    if (this.winner) {
      this.input.jumpPressed = false;
      this.input.hitPressed = false;
      return;
    }

    // Handle point celebration pause
    if (this.pointDelayTimer > 0) {
      this.pointDelayTimer -= dt;
      this.updatePlayerMovement(dt);
      if (this.pointDelayTimer <= 0) {
        if (this.playerScore >= TARGET_SCORE || this.aiScore >= TARGET_SCORE) {
          this.finishMatch();
        } else {
          this.prepareServe(this.lastPointWinner ?? 'player');
          this.emitHud();
        }
      }
      return;
    }

    this.updatePlayerMovement(dt);
    this.updateAi(dt);

    if (!this.shuttle.active && !this.shuttle.inFlight) {
      // Waiting for serve
      this.attachShuttleToServer();
      if (this.server === 'player' && this.input.hitPressed) {
        this.performServe('player');
        this.input.hitPressed = false;
      } else if (this.server === 'ai') {
        this.aiServeTimer -= dt;
        if (this.aiServeTimer <= 0) {
          this.performServe('ai');
        }
      }
      // Clear leftover hit press when AI is serving
      if (this.server === 'ai') {
        this.input.hitPressed = false;
      }
    } else if (this.shuttle.inFlight) {
      // Player swing check
      if (this.input.hitPressed) {
        this.attemptPlayerSwing();
        this.input.hitPressed = false;
      }
      this.updateShuttle(dt);
    }

    this.hudSyncTimer += dt;
    if (this.hudSyncTimer >= 0.08) {
      this.hudSyncTimer = 0;
      this.emitHud();
    }
  }

  private updatePlayerMovement(dt: number): void {
    const p = this.player;
    p.swingCooldown = Math.max(0, p.swingCooldown - dt);
    p.swingTimer = Math.max(0, p.swingTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt * 5);

    let moveDir = 0;
    if (this.input.left) moveDir -= 1;
    if (this.input.right) moveDir += 1;

    const targetVx = moveDir * PLAYER_SPEED;
    const accel = p.grounded ? 18 : 11;
    p.vx += (targetVx - p.vx) * Math.min(1, accel * dt);
    p.x += p.vx * dt;

    // Keep player on their side of the net
    const minX = COURT_LEFT + 28;
    const maxX = NET_X - 48;
    p.x = Math.max(minX, Math.min(maxX, p.x));

    // Jump
    if (this.input.jumpPressed) {
      if (p.grounded) {
        p.vy = PLAYER_JUMP_VELOCITY;
        p.grounded = false;
        sound.playJump();
        this.spawnBurst(p.x, COURT_FLOOR_Y - 4, '#bbf7d0', 6, 95);
      }
      this.input.jumpPressed = false;
    }

    if (!p.grounded) {
      p.vy += PLAYER_GRAVITY * dt;
      p.y += p.vy * dt;
      if (p.y >= COURT_FLOOR_Y) {
        p.y = COURT_FLOOR_Y;
        p.vy = 0;
        p.grounded = true;
      }
    }

    if (Math.abs(p.vx) > 25 && p.grounded) {
      p.runCycle += dt * Math.abs(p.vx) * 0.032;
    } else {
      p.runCycle *= 0.85;
    }
  }

  private updateAi(dt: number): void {
    const a = this.ai;
    const profile = DIFFICULTY_PROFILES[this.difficulty];
    a.swingCooldown = Math.max(0, a.swingCooldown - dt);
    a.swingTimer = Math.max(0, a.swingTimer - dt);
    a.aiHitCooldown = Math.max(0, a.aiHitCooldown - dt);
    a.hitFlash = Math.max(0, a.hitFlash - dt * 5);

    if (this.shuttle.inFlight) {
      a.aiReactionTimer -= dt;
      if (a.aiReactionTimer <= 0) {
        a.aiReactionTimer = profile.aiReactionDelay;
        if (this.shuttle.vx > 0 || this.shuttle.x > NET_X - 40) {
          // Predict where shuttle reaches AI hitting height (~y = 485)
          const predictedX = this.predictLandingX(this.shuttle, COURT_FLOOR_Y - 110);
          const jitter = (Math.random() - 0.5) * 2 * profile.aiErrorRange;
          a.aiTargetX = Math.max(NET_X + 54, Math.min(COURT_RIGHT - 36, predictedX + jitter));
          a.aiShouldJump =
            this.shuttle.y < COURT_FLOOR_Y - 165 &&
            this.shuttle.x > NET_X + 40 &&
            Math.random() < profile.aiJumpChance;
        } else {
          // Recover smoothly toward center of AI court
          a.aiTargetX = WORLD_WIDTH - 295;
          a.aiShouldJump = false;
        }
      }
    } else {
      a.aiTargetX = WORLD_WIDTH - 290;
      a.aiShouldJump = false;
    }

    const diffX = a.aiTargetX - a.x;
    const deadZone = 14;
    let desiredVx = 0;
    if (Math.abs(diffX) > deadZone) {
      desiredVx = Math.sign(diffX) * Math.min(profile.aiSpeed, Math.abs(diffX) * 6);
    }
    a.vx += (desiredVx - a.vx) * Math.min(1, 14 * dt);
    a.x += a.vx * dt;
    a.x = Math.max(NET_X + 48, Math.min(COURT_RIGHT - 28, a.x));

    // Jump when shuttle is high and close
    if (
      this.shuttle.inFlight &&
      this.shuttle.x > NET_X + 20 &&
      Math.abs(this.shuttle.x - a.x) < 95 &&
      this.shuttle.y < COURT_FLOOR_Y - 175 &&
      this.shuttle.vy > -180 &&
      a.grounded &&
      a.aiShouldJump
    ) {
      a.vy = PLAYER_JUMP_VELOCITY * 0.94;
      a.grounded = false;
      a.aiShouldJump = false;
    }

    if (!a.grounded) {
      a.vy += PLAYER_GRAVITY * dt;
      a.y += a.vy * dt;
      if (a.y >= COURT_FLOOR_Y) {
        a.y = COURT_FLOOR_Y;
        a.vy = 0;
        a.grounded = true;
      }
    }

    if (Math.abs(a.vx) > 25 && a.grounded) {
      a.runCycle += dt * Math.abs(a.vx) * 0.032;
    } else {
      a.runCycle *= 0.85;
    }

    // AI swing logic
    if (
      this.shuttle.inFlight &&
      !this.shuttle.netClipped &&
      this.shuttle.hitBySideThisCrossing !== 'ai' &&
      this.shuttle.x > NET_X + 18 &&
      a.aiHitCooldown <= 0
    ) {
      const racketX = a.x - 32;
      const racketY = a.y - 84;
      const dx = this.shuttle.x - racketX;
      const dy = this.shuttle.y - racketY;
      const dist = Math.hypot(dx, dy);

      const reach = this.difficulty === 'easy' ? 76 : this.difficulty === 'medium' ? 88 : 98;
      if (dist <= reach && this.shuttle.y < COURT_FLOOR_Y - 10) {
        this.performAiHit();
      }
    }
  }

  private predictLandingX(shuttle: ShuttleEntity, targetY: number): number {
    let x = shuttle.x;
    let y = shuttle.y;
    let vx = shuttle.vx;
    let vy = shuttle.vy;
    const step = 0.025;
    for (let i = 0; i < 85; i++) {
      vx += -DRAG * vx * step;
      vy += (GRAVITY - DRAG * vy) * step;
      x += vx * step;
      y += vy * step;
      if (y >= targetY && vy > 0) {
        return x;
      }
    }
    return x;
  }

  private solveVelocity(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    flightTime: number
  ): { vx: number; vy: number } {
    const T = Math.max(0.35, flightTime);
    const factor = (1 - Math.exp(-DRAG * T)) / DRAG;
    const vx = (targetX - startX) / factor;
    const vy = (targetY - startY - TERM_VY * (T - factor)) / factor;
    return { vx, vy };
  }

  private ensureClearsNet(
    startX: number,
    startY: number,
    targetX: number,
    targetY: number,
    baseFlightTime: number
  ): { vx: number; vy: number } {
    let T = baseFlightTime;
    for (let attempt = 0; attempt < 5; attempt++) {
      const vel = this.solveVelocity(startX, startY, targetX, targetY, T);
      // Simulate to check height when crossing NET_X
      let x = startX;
      let y = startY;
      let vx = vel.vx;
      let vy = vel.vy;
      let netY = 0;
      let crossed = false;
      const dt = 0.016;
      const startSide = startX < NET_X ? -1 : 1;
      for (let i = 0; i < 120; i++) {
        vx += -DRAG * vx * dt;
        vy += (GRAVITY - DRAG * vy) * dt;
        x += vx * dt;
        y += vy * dt;
        const sideNow = x < NET_X ? -1 : 1;
        if (sideNow !== startSide) {
          netY = y;
          crossed = true;
          break;
        }
      }
      if (!crossed || netY < NET_TOP_Y - 26) {
        return vel;
      }
      T += 0.14;
    }
    return this.solveVelocity(startX, startY, targetX, targetY, T);
  }

  private performServe(server: Side): void {
    const s = this.shuttle;
    const profile = DIFFICULTY_PROFILES[this.difficulty];
    s.active = true;
    s.inFlight = true;
    s.isSmash = false;
    s.netClipped = false;
    s.lastHitter = server;
    s.hitBySideThisCrossing = server;
    s.trail = [];

    if (server === 'player') {
      this.player.swingTimer = 0.24;
      this.player.swingType = 'serve';
      this.player.hitFlash = 1;
      const targetX = NET_X + 240 + Math.random() * 190;
      const vel = this.ensureClearsNet(s.x, s.y, targetX, COURT_FLOOR_Y - 30, 1.38 / profile.shuttleSpeedScale);
      s.vx = vel.vx;
      s.vy = vel.vy;
      this.stats.playerHits += 1;
      this.stats.currentRally = 1;
      this.lastShotLabel = 'เสิร์ฟ';
      this.phaseNotice = '';
      this.spawnCallout('เสิร์ฟ!', s.x, s.y - 38, '#fde68a', 0.9);
      this.spawnBurst(s.x, s.y, '#fef3c7', 9, 140);
      sound.playHit('serve');
    } else {
      this.ai.swingTimer = 0.24;
      this.ai.swingType = 'serve';
      this.ai.hitFlash = 1;
      const targetX = COURT_LEFT + 170 + Math.random() * 210;
      const vel = this.ensureClearsNet(s.x, s.y, targetX, COURT_FLOOR_Y - 30, 1.42 / profile.shuttleSpeedScale);
      s.vx = vel.vx;
      s.vy = vel.vy;
      this.stats.aiHits += 1;
      this.stats.currentRally = 1;
      this.lastShotLabel = 'คู่แข่งเสิร์ฟ';
      this.phaseNotice = '';
      this.spawnCallout('เสิร์ฟ!', s.x, s.y - 38, '#fca5a5', 0.9);
      this.spawnBurst(s.x, s.y, '#fecaca', 9, 140);
      sound.playHit('serve');
    }
    this.emitHud();
  }

  private attemptPlayerSwing(): void {
    const p = this.player;
    if (p.swingCooldown > 0) return;

    p.swingTimer = 0.24;
    p.swingCooldown = 0.2;
    p.swingType = !p.grounded ? 'smash' : 'clear';

    const s = this.shuttle;
    if (s.netClipped || s.hitBySideThisCrossing === 'player' || s.x > NET_X + 34) {
      sound.playSwing();
      return;
    }

    // Generous kid-friendly racket hitbox around player
    const racketX = p.x + 34;
    const racketY = p.y - 84;
    const bodyX = p.x + 12;
    const bodyY = p.y - 68;
    const dist = Math.min(Math.hypot(s.x - racketX, s.y - racketY), Math.hypot(s.x - bodyX, s.y - bodyY));
    const maxReach = p.grounded ? 116 : 132;

    if (dist <= maxReach && s.y < COURT_FLOOR_Y - 6) {
      const profile = DIFFICULTY_PROFILES[this.difficulty];
      const isJumpSmash = !p.grounded && s.y < COURT_FLOOR_Y - 125;
      const movingForward = this.input.right;
      const movingBack = this.input.left;

      let targetX: number;
      let flightTime: number;
      let shotLabel: string;
      let calloutColor: string;
      let smash = false;

      if (isJumpSmash) {
        // Powerful golden jump smash!
        smash = true;
        targetX = NET_X + 180 + Math.random() * 290;
        flightTime = 0.56 / profile.shuttleSpeedScale;
        shotLabel = 'ตบแรง!';
        calloutColor = '#fbbf24';
        p.swingType = 'smash';
        this.stats.playerSmashes += 1;
        this.hitstopTimer = 0.04;
        this.screenShake = 8;
        this.spawnBurst(s.x, s.y, '#fbbf24', 18, 300);
        sound.playHit('smash');
      } else if (movingForward) {
        // Crisp aggressive drive shot
        targetX = NET_X + 150 + Math.random() * 220;
        flightTime = 0.92 / profile.shuttleSpeedScale;
        shotLabel = 'ลูกพุ่ง!';
        calloutColor = '#7dd3fc';
        this.spawnBurst(s.x, s.y, '#bae6fd', 12, 200);
        sound.playHit('clear');
      } else if (movingBack) {
        // High defensive clear / lob
        targetX = NET_X + 340 + Math.random() * 170;
        flightTime = 1.48 / profile.shuttleSpeedScale;
        shotLabel = 'ลูกโด่ง!';
        calloutColor = '#a7f3d0';
        this.spawnBurst(s.x, s.y, '#d1fae5', 10, 170);
        sound.playHit('clear');
      } else {
        // Balanced crisp clear
        targetX = NET_X + 240 + Math.random() * 240;
        flightTime = 1.18 / profile.shuttleSpeedScale;
        shotLabel = 'โดน!';
        calloutColor = '#fef08a';
        this.spawnBurst(s.x, s.y, '#fef9c3', 11, 185);
        sound.playHit('clear');
      }

      targetX = Math.min(COURT_RIGHT - 28, Math.max(NET_X + 120, targetX));
      const vel = smash
        ? this.solveVelocity(s.x, s.y, targetX, COURT_FLOOR_Y - 12, flightTime)
        : this.ensureClearsNet(s.x, s.y, targetX, COURT_FLOOR_Y - 16, flightTime);

      s.vx = vel.vx;
      s.vy = vel.vy;
      s.isSmash = smash;
      s.lastHitter = 'player';
      s.hitBySideThisCrossing = 'player';
      p.hitFlash = 1;

      this.stats.playerHits += 1;
      this.stats.currentRally += 1;
      if (this.stats.currentRally > this.stats.longestRally) {
        this.stats.longestRally = this.stats.currentRally;
      }
      this.lastShotLabel = shotLabel;
      this.spawnCallout(shotLabel, s.x, s.y - 38, calloutColor, smash ? 1.25 : 0.96);
      this.emitHud();
    } else {
      // Missed swing feedback
      sound.playSwing();
      if (s.x < NET_X && dist < 210) {
        this.spawnCallout('พลาด!', p.x + 20, p.y - 122, '#fca5a5', 0.85);
      }
    }
  }

  private performAiHit(): void {
    const a = this.ai;
    const s = this.shuttle;
    const profile = DIFFICULTY_PROFILES[this.difficulty];

    a.swingTimer = 0.24;
    a.aiHitCooldown = 0.36;
    a.hitFlash = 1;

    // Slight unforced error chance on Easy so kids win satisfying rallies
    const isEasyMiss = this.difficulty === 'easy' && this.stats.currentRally >= 3 && Math.random() < 0.2;
    const canSmash = s.y < COURT_FLOOR_Y - 140 && Math.random() < profile.aiSmashChance && !isEasyMiss;

    let targetX: number;
    let flightTime: number;
    let smash = false;

    if (canSmash) {
      smash = true;
      a.swingType = 'smash';
      targetX = COURT_LEFT + 95 + Math.random() * 280;
      flightTime = 0.64 / profile.shuttleSpeedScale;
      this.hitstopTimer = 0.03;
      this.screenShake = 6;
      this.spawnBurst(s.x, s.y, '#fb7185', 14, 240);
      this.spawnCallout('ตบสวน!', s.x, s.y - 36, '#fda4af', 1.05);
      sound.playHit('smash');
    } else if (isEasyMiss) {
      a.swingType = 'clear';
      // Gently pops wide or short
      targetX = Math.random() < 0.5 ? COURT_LEFT - 55 : NET_X - 180;
      flightTime = 1.28;
      this.spawnBurst(s.x, s.y, '#fecaca', 8, 130);
      sound.playHit('clear');
    } else {
      a.swingType = 'clear';
      targetX = COURT_LEFT + 115 + Math.random() * 320;
      flightTime = (1.16 + Math.random() * 0.32) / profile.shuttleSpeedScale;
      this.spawnBurst(s.x, s.y, '#ffe4e6', 9, 160);
      sound.playHit('clear');
    }

    const vel = smash
      ? this.solveVelocity(s.x, s.y, targetX, COURT_FLOOR_Y - 10, flightTime)
      : this.ensureClearsNet(s.x, s.y, targetX, COURT_FLOOR_Y - 14, flightTime);

    s.vx = vel.vx;
    s.vy = vel.vy;
    s.isSmash = smash;
    s.lastHitter = 'ai';
    s.hitBySideThisCrossing = 'ai';

    this.stats.aiHits += 1;
    this.stats.currentRally += 1;
    if (this.stats.currentRally > this.stats.longestRally) {
      this.stats.longestRally = this.stats.currentRally;
    }
    this.lastShotLabel = smash ? 'คู่แข่งตบ!' : 'คู่แข่งรับได้';
    this.emitHud();
  }

  private updateShuttle(dt: number): void {
    const s = this.shuttle;
    const prevX = s.x;

    // Update velocity with air drag
    s.vx += -DRAG * s.vx * dt;
    s.vy += (GRAVITY - DRAG * s.vy) * dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;

    // Keep shuttle from vanishing far above ceiling
    if (s.y < 36) {
      s.y = 36;
      s.vy = Math.abs(s.vy) * 0.3;
    }

    // Rotate nose toward velocity direction
    if (Math.hypot(s.vx, s.vy) > 15) {
      s.angle = Math.atan2(s.vy, s.vx);
    }

    // Record ribbon trail
    s.trail.push({ x: s.x, y: s.y, alpha: 1, isSmash: s.isSmash });
    if (s.trail.length > (s.isSmash ? 18 : 13)) {
      s.trail.shift();
    }
    for (let i = 0; i < s.trail.length; i++) {
      s.trail[i].alpha = (i + 1) / s.trail.length;
    }

    // Net collision check
    const crossedNetX =
      (prevX < NET_X && s.x >= NET_X) || (prevX > NET_X && s.x <= NET_X);
    if (!s.netClipped && crossedNetX && s.y >= NET_TOP_Y - 4) {
      s.netClipped = true;
      s.isSmash = false;
      s.vx = -s.vx * 0.22;
      s.vy = -120;
      s.x = prevX < NET_X ? NET_X - NET_HALF_WIDTH - 8 : NET_X + NET_HALF_WIDTH + 8;
      this.spawnBurst(NET_X, Math.max(NET_TOP_Y, s.y), '#ffffff', 10, 140);
      this.spawnCallout('ติดเน็ต!', NET_X, Math.max(NET_TOP_Y - 30, s.y - 30), '#fda4af', 1.0);
      sound.playNet();
    }

    // Clear hit lock when crossing net cleanly
    if (crossedNetX && !s.netClipped) {
      s.hitBySideThisCrossing = null;
    }

    // Floor hit detection (scoring!)
    if (s.y >= COURT_FLOOR_Y - 8) {
      s.y = COURT_FLOOR_Y - 8;
      s.inFlight = false;
      sound.playFloor();
      this.spawnBurst(s.x, COURT_FLOOR_Y - 6, '#e2e8f0', 12, 160);

      let pointWinner: Side;
      let reason: string;

      if (s.x < COURT_LEFT) {
        // Out on player's back line
        pointWinner = s.lastHitter === 'ai' ? 'player' : 'ai';
        reason = 'ลูกออก!';
      } else if (s.x > COURT_RIGHT) {
        // Out on AI's back line
        pointWinner = s.lastHitter === 'player' ? 'ai' : 'player';
        reason = 'ลูกออก!';
      } else if (s.x < NET_X) {
        // Landed inside player's court
        pointWinner = 'ai';
        reason = s.netClipped ? 'ติดเน็ต!' : 'พลาด!';
        this.stats.playerMisses += 1;
      } else {
        // Landed inside AI's court
        pointWinner = 'player';
        reason = s.netClipped ? 'คู่แข่งติดเน็ต!' : 'ได้แต้ม!';
      }

      this.awardPoint(pointWinner, reason, s.x);
    }
  }

  private awardPoint(winner: Side, reason: string, impactX: number): void {
    this.lastPointWinner = winner;
    if (winner === 'player') {
      this.playerScore += 1;
      this.phaseNotice = `${reason} ${this.playerName} +1 แต้ม`;
      this.spawnCallout(reason, Math.max(150, Math.min(WORLD_WIDTH - 150, impactX)), COURT_FLOOR_Y - 78, '#4ade80', 1.25, '+1 แต้ม');
      sound.playPoint(true);
    } else {
      this.aiScore += 1;
      this.phaseNotice = `${reason} ${this.opponent.name} +1 แต้ม`;
      this.spawnCallout(reason, Math.max(150, Math.min(WORLD_WIDTH - 150, impactX)), COURT_FLOOR_Y - 78, '#fca5a5', 1.2, '+1 AI');
      sound.playPoint(false);
    }

    this.pointDelayTimer = 1.22;
    this.emitHud();
  }

  private finishMatch(): void {
    this.winner = this.playerScore >= TARGET_SCORE ? 'player' : 'ai';
    this.phaseNotice =
      this.winner === 'player'
        ? `${this.playerName} ชนะการแข่งขัน!`
        : `${this.opponent.name} ชนะการแข่งขัน!`;
    sound.playMatchEnd(this.winner === 'player');
    this.emitHud();
    this.callbacks.onMatchEnd(this.winner, this.playerScore, this.aiScore, { ...this.stats });
  }

  private spawnBurst(x: number, y: number, color: string, count: number, speed: number): void {
    for (let i = 0; i < count; i++) {
      const angle = (Math.PI * 2 * i) / count + Math.random() * 0.6;
      const spd = speed * (0.45 + Math.random() * 0.7);
      this.particles.push({
        x,
        y,
        vx: Math.cos(angle) * spd,
        vy: Math.sin(angle) * spd - 40,
        size: 3 + Math.random() * 4.5,
        color,
        alpha: 1,
        life: 0,
        maxLife: 0.34 + Math.random() * 0.24,
      });
    }
  }

  private spawnCallout(
    text: string,
    x: number,
    y: number,
    color: string,
    scale = 1,
    subtext?: string
  ): void {
    this.callouts.push({
      text,
      subtext,
      x,
      y,
      color,
      life: 0,
      maxLife: 0.92,
      scale,
    });
  }

  private updateParticles(dt: number): void {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.particles.splice(i, 1);
        continue;
      }
      p.vy += 420 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.alpha = 1 - p.life / p.maxLife;
    }
  }

  private updateCallouts(dt: number): void {
    for (let i = this.callouts.length - 1; i >= 0; i--) {
      const c = this.callouts[i];
      c.life += dt;
      if (c.life >= c.maxLife) {
        this.callouts.splice(i, 1);
        continue;
      }
      c.y -= 48 * dt;
    }
  }

  private emitHud(): void {
    this.callbacks.onHudUpdate({
      playerScore: this.playerScore,
      aiScore: this.aiScore,
      server: this.server,
      phaseNotice: this.phaseNotice,
      rallyCount: this.stats.currentRally,
      waitingForServe: !this.shuttle.active && !this.shuttle.inFlight && this.pointDelayTimer <= 0 && !this.winner,
      lastPointWinner: this.lastPointWinner,
      lastShotLabel: this.lastShotLabel,
      stats: { ...this.stats },
      winner: this.winner,
    });
  }

  // ==================== RENDERING ====================

  private render(): void {
    const ctx = this.ctx;
    const width = this.canvas.width;
    const height = this.canvas.height;
    if (width === 0 || height === 0) return;

    ctx.save();
    ctx.clearRect(0, 0, width, height);

    // Letterbox-free cover/fit scale keeping entire 1280x720 court clearly visible
    const scaleX = width / WORLD_WIDTH;
    const scaleY = height / WORLD_HEIGHT;
    const scale = Math.min(scaleX, scaleY);
    const offsetX = (width - WORLD_WIDTH * scale) / 2;
    const offsetY = (height - WORLD_HEIGHT * scale) / 2;

    // Fill outer margin seamlessly with deep stadium green
    ctx.fillStyle = '#07241a';
    ctx.fillRect(0, 0, width, height);

    ctx.translate(offsetX, offsetY);
    ctx.scale(scale, scale);

    // Subtle impact screen shake
    if (this.screenShake > 0.2) {
      const sx = (Math.random() - 0.5) * this.screenShake;
      const sy = (Math.random() - 0.5) * this.screenShake;
      ctx.translate(sx, sy);
    }

    this.drawArenaBackground(ctx);
    this.drawCourtFloor(ctx);
    this.drawLandingGuide(ctx);
    this.drawShadows(ctx);
    this.drawHitReachRing(ctx);
    this.drawCharacter(ctx, this.player, '#0ea5e9', '#bae6fd', '#fbbf24', true);
    this.drawCharacter(ctx, this.ai, this.opponent.jersey, this.opponent.accent, this.opponent.band, false);
    this.drawNet(ctx);
    this.drawShuttleTrail(ctx);
    this.drawShuttle(ctx);
    this.drawParticles(ctx);
    this.drawCallouts(ctx);

    ctx.restore();
  }

  private drawArenaBackground(ctx: CanvasRenderingContext2D): void {
    // Deep stadium wall gradient
    const bgGrad = ctx.createLinearGradient(0, 0, 0, COURT_FLOOR_Y - 26);
    bgGrad.addColorStop(0, '#062017');
    bgGrad.addColorStop(0.55, '#0b3828');
    bgGrad.addColorStop(1, '#0e4934');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, WORLD_WIDTH, COURT_FLOOR_Y - 20);

    // Overhead structural rafters
    ctx.strokeStyle = 'rgba(255,255,255,0.045)';
    ctx.lineWidth = 4;
    for (let x = 80; x < WORLD_WIDTH; x += 220) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x + 90, 95);
      ctx.moveTo(x + 90, 0);
      ctx.lineTo(x, 95);
      ctx.stroke();
    }
    ctx.fillStyle = 'rgba(4, 22, 16, 0.55)';
    ctx.fillRect(0, 0, WORLD_WIDTH, 22);

    // Warm overhead stadium light cones
    const lampXs = [240, 640, 1040];
    lampXs.forEach((lx) => {
      const coneGrad = ctx.createLinearGradient(lx, 30, lx, COURT_FLOOR_Y);
      coneGrad.addColorStop(0, 'rgba(254, 243, 199, 0.16)');
      coneGrad.addColorStop(0.45, 'rgba(254, 243, 199, 0.05)');
      coneGrad.addColorStop(1, 'rgba(254, 243, 199, 0)');
      ctx.fillStyle = coneGrad;
      ctx.beginPath();
      ctx.moveTo(lx - 48, 30);
      ctx.lineTo(lx + 48, 30);
      ctx.lineTo(lx + 240, COURT_FLOOR_Y);
      ctx.lineTo(lx - 240, COURT_FLOOR_Y);
      ctx.closePath();
      ctx.fill();

      // Lamp fixture
      ctx.fillStyle = '#fef3c7';
      ctx.fillRect(lx - 38, 22, 76, 8);
    });

    // Subtle stadium seating tiers in background
    ctx.fillStyle = 'rgba(5, 29, 20, 0.65)';
    ctx.fillRect(0, 320, WORLD_WIDTH, 118);
    ctx.fillStyle = 'rgba(7, 37, 26, 0.8)';
    ctx.fillRect(0, 368, WORLD_WIDTH, 70);

    // Quiet arena divider banners
    ctx.fillStyle = '#093424';
    ctx.fillRect(0, 444, WORLD_WIDTH, 118);
    ctx.fillStyle = 'rgba(255,255,255,0.08)';
    ctx.fillRect(0, 444, WORLD_WIDTH, 3);
    ctx.fillStyle = 'rgba(245, 158, 11, 0.16)';
    ctx.fillRect(0, 548, WORLD_WIDTH, 4);

    // Subtle geometric stadium wall stripes
    ctx.fillStyle = 'rgba(255,255,255,0.03)';
    for (let x = 140; x < WORLD_WIDTH; x += 280) {
      ctx.fillRect(x, 466, 120, 62);
    }

    // Back row faint silhouettes (subtle, cheerful atmosphere)
    ctx.fillStyle = 'rgba(13, 66, 46, 0.52)';
    for (let i = 0; i < 26; i++) {
      const sx = 24 + i * 50;
      const bob = Math.sin(this.elapsed * 1.4 + i * 0.9) * (this.pointDelayTimer > 0 ? 5 : 1);
      ctx.beginPath();
      ctx.arc(sx, 398 + (i % 2) * 14 + bob, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.beginPath();
      ctx.roundRect(sx - 11, 408 + (i % 2) * 14 + bob, 22, 26, 8);
      ctx.fill();
    }
  }

  private drawCourtFloor(ctx: CanvasRenderingContext2D): void {
    const floorTop = COURT_FLOOR_Y - 58;

    // Outer dark green apron
    ctx.fillStyle = '#0a3d29';
    ctx.fillRect(0, floorTop, WORLD_WIDTH, WORLD_HEIGHT - floorTop);

    // Main vibrant badminton court mat trapezoid (slight 2.5D depth)
    const matGrad = ctx.createLinearGradient(0, floorTop + 4, 0, WORLD_HEIGHT);
    matGrad.addColorStop(0, '#0f6a46');
    matGrad.addColorStop(0.5, '#137c52');
    matGrad.addColorStop(1, '#0e5d3e');
    ctx.fillStyle = matGrad;
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT + 34, floorTop + 6);
    ctx.lineTo(COURT_RIGHT - 34, floorTop + 6);
    ctx.lineTo(COURT_RIGHT + 26, WORLD_HEIGHT - 16);
    ctx.lineTo(COURT_LEFT - 26, WORLD_HEIGHT - 16);
    ctx.closePath();
    ctx.fill();

    // Subtle glossy overhead reflection sheen across the floor
    const sheen = ctx.createRadialGradient(NET_X, COURT_FLOOR_Y + 8, 40, NET_X, COURT_FLOOR_Y + 8, 520);
    sheen.addColorStop(0, 'rgba(255,255,255,0.09)');
    sheen.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = sheen;
    ctx.fillRect(COURT_LEFT - 30, floorTop, COURT_RIGHT - COURT_LEFT + 60, 180);

    // Crisp painted white court boundary lines
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.92)';
    ctx.lineWidth = 4;
    ctx.lineJoin = 'round';

    // Outer court perimeter
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT + 34, floorTop + 6);
    ctx.lineTo(COURT_RIGHT - 34, floorTop + 6);
    ctx.lineTo(COURT_RIGHT + 14, COURT_FLOOR_Y + 38);
    ctx.lineTo(COURT_LEFT - 14, COURT_FLOOR_Y + 38);
    ctx.closePath();
    ctx.stroke();

    // Horizontal middle center line (perspectived)
    const midY = (floorTop + 6 + COURT_FLOOR_Y + 38) / 2;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT + 10, midY);
    ctx.lineTo(COURT_RIGHT - 10, midY);
    ctx.stroke();

    // Vertical baseline & service lines (gives strong badminton court identity!)
    const drawCourtLine = (xTop: number, xBot: number) => {
      ctx.beginPath();
      ctx.moveTo(xTop, floorTop + 6);
      ctx.lineTo(xBot, COURT_FLOOR_Y + 38);
      ctx.stroke();
    };

    // Short service lines
    drawCourtLine(NET_X - 148, NET_X - 164);
    drawCourtLine(NET_X + 148, NET_X + 164);
    // Doubles back service lines
    drawCourtLine(COURT_LEFT + 92, COURT_LEFT + 54);
    drawCourtLine(COURT_RIGHT - 92, COURT_RIGHT - 54);

    // Highlight player & AI baseline markers directly along contact strip
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(COURT_LEFT, COURT_FLOOR_Y + 1);
    ctx.lineTo(COURT_RIGHT, COURT_FLOOR_Y + 1);
    ctx.stroke();

    // Subtle side label marks on front apron (clean & legible)
    ctx.font = '600 13px "Kanit", sans-serif';
    ctx.fillStyle = 'rgba(255,255,255,0.42)';
    ctx.textAlign = 'left';
    ctx.fillText('ฝั่งผู้เล่น', COURT_LEFT + 28, WORLD_HEIGHT - 30);
    ctx.textAlign = 'right';
    ctx.fillText('ฝั่งคู่แข่ง', COURT_RIGHT - 28, WORLD_HEIGHT - 30);
  }

  private drawLandingGuide(ctx: CanvasRenderingContext2D): void {
    if (!this.shuttle.inFlight || this.shuttle.netClipped) return;
    const landX = this.predictLandingX(this.shuttle, COURT_FLOOR_Y - 6);
    if (landX < COURT_LEFT - 40 || landX > COURT_RIGHT + 40) return;

    const isPlayerSide = landX < NET_X;
    const distToFloor = Math.max(0, COURT_FLOOR_Y - this.shuttle.y);
    const urgency = 1 - Math.min(1, distToFloor / 440);
    const radiusX = 24 - urgency * 6;
    const radiusY = 7 - urgency * 1.5;

    ctx.save();
    ctx.strokeStyle = isPlayerSide
      ? `rgba(251, 191, 36, ${0.3 + urgency * 0.55})`
      : `rgba(125, 211, 252, ${0.22 + urgency * 0.35})`;
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(landX, COURT_FLOOR_Y + 2, radiusX, radiusY, 0, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private drawHitReachRing(ctx: CanvasRenderingContext2D): void {
    // Subtle glowing cue on player side when shuttle enters comfortable hitting range
    if (!this.shuttle.inFlight || this.shuttle.netClipped || this.shuttle.hitBySideThisCrossing === 'player') {
      return;
    }
    const p = this.player;
    const racketX = p.x + 34;
    const racketY = p.y - 84;
    const dist = Math.hypot(this.shuttle.x - racketX, this.shuttle.y - racketY);
    if (dist <= 135 && this.shuttle.x < NET_X + 24) {
      ctx.save();
      ctx.strokeStyle = !p.grounded ? 'rgba(251, 191, 36, 0.72)' : 'rgba(186, 230, 253, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(racketX, racketY, 44 + Math.sin(this.elapsed * 16) * 4, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawShadows(ctx: CanvasRenderingContext2D): void {
    // Player shadow
    const pHeight = Math.max(0, COURT_FLOOR_Y - this.player.y);
    const pScale = Math.max(0.45, 1 - pHeight / 320);
    ctx.fillStyle = `rgba(4, 24, 16, ${0.38 * pScale})`;
    ctx.beginPath();
    ctx.ellipse(this.player.x, COURT_FLOOR_Y + 3, 30 * pScale, 8 * pScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // AI shadow
    const aHeight = Math.max(0, COURT_FLOOR_Y - this.ai.y);
    const aScale = Math.max(0.45, 1 - aHeight / 320);
    ctx.fillStyle = `rgba(4, 24, 16, ${0.38 * aScale})`;
    ctx.beginPath();
    ctx.ellipse(this.ai.x, COURT_FLOOR_Y + 3, 30 * aScale, 8 * aScale, 0, 0, Math.PI * 2);
    ctx.fill();

    // Shuttlecock shadow
    const sHeight = Math.max(0, COURT_FLOOR_Y - this.shuttle.y);
    const sScale = Math.max(0.28, 1 - sHeight / 520);
    ctx.fillStyle = `rgba(4, 24, 16, ${0.32 * sScale})`;
    ctx.beginPath();
    ctx.ellipse(this.shuttle.x, COURT_FLOOR_Y + 2, 16 * sScale, 4.5 * sScale, 0, 0, Math.PI * 2);
    ctx.fill();
  }

  private drawCharacter(
    ctx: CanvasRenderingContext2D,
    p: PlayerEntity,
    jerseyColor: string,
    accentColor: string,
    headbandColor: string,
    isPlayer: boolean
  ): void {
    ctx.save();
    ctx.translate(p.x, p.y);

    const breathe = Math.sin(this.elapsed * 4.2 + (isPlayer ? 0 : 1.7)) * 1.8;
    const legSwing = p.grounded ? Math.sin(p.runCycle) * 14 : 11;
    const bodyTilt = Math.max(-0.14, Math.min(0.14, p.vx * 0.00028));

    ctx.rotate(bodyTilt);

    const dir = p.facing;

    // Legs & sneakers
    ctx.lineCap = 'round';
    // Back leg
    ctx.strokeStyle = '#fde68a';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(-6 * dir, -34);
    ctx.lineTo(-10 * dir - legSwing * 0.85, -8);
    ctx.stroke();
    ctx.fillStyle = '#f8fafc';
    ctx.beginPath();
    ctx.roundRect(-18 * dir - legSwing * 0.85 + (dir < 0 ? -4 : 0), -12, 22, 10, 5);
    ctx.fill();

    // Front leg
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.moveTo(6 * dir, -34);
    ctx.lineTo(10 * dir + legSwing, -8);
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(2 * dir + legSwing + (dir < 0 ? -12 : 0), -12, 24, 10, 5);
    ctx.fill();
    // Shoe accent stripe
    ctx.fillStyle = jerseyColor;
    ctx.fillRect(6 * dir + legSwing + (dir < 0 ? -10 : 0), -6, 14, 3);

    // Shorts
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.roundRect(-17, -48 + breathe, 34, 22, 7);
    ctx.fill();
    ctx.fillStyle = accentColor;
    ctx.fillRect(-17, -44 + breathe, 4, 14);
    ctx.fillRect(13, -44 + breathe, 4, 14);

    // Torso / Jersey
    ctx.fillStyle = p.hitFlash > 0.2 ? '#ffffff' : jerseyColor;
    ctx.beginPath();
    ctx.roundRect(-19, -86 + breathe, 38, 43, 12);
    ctx.fill();
    // Sporty diagonal stripe on jersey
    ctx.fillStyle = accentColor;
    ctx.globalAlpha = 0.45;
    ctx.beginPath();
    ctx.moveTo(-18, -56 + breathe);
    ctx.lineTo(16, -84 + breathe);
    ctx.lineTo(19, -76 + breathe);
    ctx.lineTo(-14, -48 + breathe);
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;

    // Head
    ctx.fillStyle = '#fed7aa';
    ctx.beginPath();
    ctx.arc(2 * dir, -104 + breathe, 18, 0, Math.PI * 2);
    ctx.fill();

    // Hair
    ctx.fillStyle = isPlayer ? '#1e293b' : '#292524';
    ctx.beginPath();
    ctx.arc(1 * dir, -109 + breathe, 18.5, Math.PI * 0.95, Math.PI * 2.15);
    ctx.fill();

    // Headband
    ctx.fillStyle = headbandColor;
    ctx.beginPath();
    ctx.roundRect(-16, -114 + breathe, 32, 6, 3);
    ctx.fill();

    // Eye & cheerful focused expression
    ctx.fillStyle = '#0f172a';
    ctx.beginPath();
    ctx.arc(9 * dir, -103 + breathe, 2.7, 0, Math.PI * 2);
    ctx.fill();
    // Smile / determination
    ctx.strokeStyle = '#7c2d12';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(8 * dir, -96 + breathe, 4, 0.2, Math.PI - 0.3);
    ctx.stroke();

    // Off-hand balance arm
    ctx.strokeStyle = '#fed7aa';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(-14 * dir, -76 + breathe);
    ctx.lineTo(-27 * dir, -62 + breathe - legSwing * 0.2);
    ctx.stroke();

    // Racket arm + badminton racket swing arc
    let swingAngle = -0.75; // ready pose upward
    let swingProgress = 0;
    if (p.swingTimer > 0) {
      swingProgress = 1 - p.swingTimer / p.swingDuration;
      if (p.swingType === 'smash') {
        swingAngle = -2.1 + swingProgress * 2.95;
      } else if (p.swingType === 'serve') {
        swingAngle = 0.85 - swingProgress * 1.45;
      } else {
        swingAngle = -1.65 + swingProgress * 2.25;
      }
    } else {
      swingAngle = -0.68 + Math.sin(this.elapsed * 3.5) * 0.08;
    }

    ctx.save();
    ctx.translate(12 * dir, -74 + breathe);
    ctx.scale(dir, 1);

    // Swoosh motion arc while swinging
    if (p.swingTimer > 0) {
      ctx.save();
      ctx.strokeStyle = p.swingType === 'smash' ? 'rgba(251, 191, 36, 0.85)' : 'rgba(255, 255, 255, 0.65)';
      ctx.lineWidth = p.swingType === 'smash' ? 12 : 7;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(0, 0, 62, swingAngle - 0.9, swingAngle);
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(swingAngle);

    // Arm
    ctx.strokeStyle = '#fef3c7';
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(26, 0);
    ctx.stroke();

    // Racket handle
    ctx.strokeStyle = isPlayer ? '#fbbf24' : '#ffffff';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.moveTo(22, 0);
    ctx.lineTo(36, 0);
    ctx.stroke();

    // Racket shaft
    ctx.strokeStyle = '#e2e8f0';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(36, 0);
    ctx.lineTo(56, 0);
    ctx.stroke();

    // Racket oval head + mesh strings
    ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
    ctx.strokeStyle = p.swingType === 'smash' && p.swingTimer > 0 ? '#fbbf24' : isPlayer ? '#ffffff' : '#fda4af';
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.ellipse(72, 0, 16, 11, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner cross strings
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(64, -9);
    ctx.lineTo(64, 9);
    ctx.moveTo(72, -10.5);
    ctx.lineTo(72, 10.5);
    ctx.moveTo(80, -9);
    ctx.lineTo(80, 9);
    ctx.moveTo(57, -4);
    ctx.lineTo(87, -4);
    ctx.moveTo(57, 4);
    ctx.lineTo(87, 4);
    ctx.stroke();

    ctx.restore();

    // Tiny overhead marker triangle above player so kids never lose track of themselves
    if (isPlayer) {
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.moveTo(0, -134 + breathe);
      ctx.lineTo(-7, -144 + breathe);
      ctx.lineTo(7, -144 + breathe);
      ctx.closePath();
      ctx.fill();
    }

    ctx.restore();
  }

  private drawNet(ctx: CanvasRenderingContext2D): void {
    const netBottom = COURT_FLOOR_Y + 6;
    const netHeight = netBottom - NET_TOP_Y;

    // Net shadow on floor
    ctx.fillStyle = 'rgba(0,0,0,0.22)';
    ctx.fillRect(NET_X - 4, COURT_FLOOR_Y + 2, 12, 6);

    // Semi-transparent mesh grid
    ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
    ctx.fillRect(NET_X - 4, NET_TOP_Y + 8, 8, netHeight - 8);

    ctx.strokeStyle = 'rgba(255, 255, 255, 0.42)';
    ctx.lineWidth = 1.2;
    for (let y = NET_TOP_Y + 14; y < netBottom; y += 14) {
      ctx.beginPath();
      ctx.moveTo(NET_X - 5, y);
      ctx.lineTo(NET_X + 5, y);
      ctx.stroke();
    }

    // Diagonal cross weave visual
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.25)';
    for (let y = NET_TOP_Y + 10; y < netBottom - 10; y += 22) {
      ctx.beginPath();
      ctx.moveTo(NET_X - 5, y);
      ctx.lineTo(NET_X + 5, y + 14);
      ctx.moveTo(NET_X + 5, y);
      ctx.lineTo(NET_X - 5, y + 14);
      ctx.stroke();
    }

    // Crisp silver steel pole
    const poleGrad = ctx.createLinearGradient(NET_X - 7, 0, NET_X + 7, 0);
    poleGrad.addColorStop(0, '#94a3b8');
    poleGrad.addColorStop(0.5, '#f8fafc');
    poleGrad.addColorStop(1, '#64748b');
    ctx.fillStyle = poleGrad;
    ctx.fillRect(NET_X - 5, NET_TOP_Y + 10, 10, netHeight);

    // Base stand foot
    ctx.fillStyle = '#334155';
    ctx.beginPath();
    ctx.roundRect(NET_X - 18, COURT_FLOOR_Y, 36, 10, 4);
    ctx.fill();

    // Bright white top tape band
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.roundRect(NET_X - 7, NET_TOP_Y - 2, 14, 15, 3);
    ctx.fill();
    // Tiny top cap
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(NET_X - 5, NET_TOP_Y - 5, 10, 4);
  }

  private drawShuttleTrail(ctx: CanvasRenderingContext2D): void {
    const trail = this.shuttle.trail;
    if (trail.length < 2) return;

    ctx.save();
    ctx.lineCap = 'round';
    for (let i = 1; i < trail.length; i++) {
      const p0 = trail[i - 1];
      const p1 = trail[i];
      const width = (p1.isSmash ? 10 : 6) * p1.alpha;
      ctx.strokeStyle = p1.isSmash
        ? `rgba(251, 191, 36, ${p1.alpha * 0.65})`
        : `rgba(255, 255, 255, ${p1.alpha * 0.42})`;
      ctx.lineWidth = width;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShuttle(ctx: CanvasRenderingContext2D): void {
    const s = this.shuttle;
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(s.angle);

    // Glow halo on smash or while ready to serve
    if (s.isSmash) {
      const g = ctx.createRadialGradient(0, 0, 4, 0, 0, 28);
      g.addColorStop(0, 'rgba(251, 191, 36, 0.72)');
      g.addColorStop(1, 'rgba(251, 191, 36, 0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(0, 0, 28, 0, Math.PI * 2);
      ctx.fill();
    } else if (!s.active && !s.inFlight && this.server === 'player') {
      const pulse = 18 + Math.sin(this.elapsed * 6) * 5;
      ctx.strokeStyle = 'rgba(251, 191, 36, 0.75)';
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(0, 0, pulse, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Feathered skirt (pointing backward behind cork)
    ctx.fillStyle = s.isSmash ? '#fef3c7' : '#ffffff';
    ctx.strokeStyle = '#cbd5e1';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.moveTo(-2, -5);
    ctx.lineTo(-22, -13);
    ctx.lineTo(-19, 0);
    ctx.lineTo(-22, 13);
    ctx.lineTo(-2, 5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // Feather rib lines
    ctx.strokeStyle = '#94a3b8';
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    ctx.moveTo(-3, -3);
    ctx.lineTo(-20, -8);
    ctx.moveTo(-3, 0);
    ctx.lineTo(-19, 0);
    ctx.moveTo(-3, 3);
    ctx.lineTo(-20, 8);
    ctx.stroke();

    // Golden binding band
    ctx.fillStyle = '#f59e0b';
    ctx.fillRect(-5, -6, 4, 12);

    // Cork rounded nose
    ctx.fillStyle = '#ffffff';
    ctx.strokeStyle = '#1e293b';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(3, 0, 7.5, -Math.PI / 2, Math.PI / 2);
    ctx.lineTo(-2, 7.5);
    ctx.lineTo(-2, -7.5);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.restore();
  }

  private drawParticles(ctx: CanvasRenderingContext2D): void {
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = Math.max(0, p.alpha);
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawCallouts(ctx: CanvasRenderingContext2D): void {
    for (const c of this.callouts) {
      const progress = c.life / c.maxLife;
      const alpha = progress < 0.2 ? progress / 0.2 : 1 - (progress - 0.2) / 0.8;
      const pop = progress < 0.14 ? 0.72 + (progress / 0.14) * 0.38 : 1.0;

      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(c.scale * pop, c.scale * pop);
      ctx.globalAlpha = Math.max(0, alpha);
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = '800 30px "Kanit", sans-serif';
      ctx.lineWidth = 7;
      ctx.strokeStyle = 'rgba(6, 32, 23, 0.9)';
      ctx.strokeText(c.text, 0, 0);
      ctx.fillStyle = c.color;
      ctx.fillText(c.text, 0, 0);

      if (c.subtext) {
        ctx.font = '700 17px "Kanit", sans-serif';
        ctx.lineWidth = 4;
        ctx.strokeText(c.subtext, 0, 26);
        ctx.fillStyle = '#ffffff';
        ctx.fillText(c.subtext, 0, 26);
      }

      ctx.restore();
    }
  }
}
