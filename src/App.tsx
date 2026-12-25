import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Home,
  Pause,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { RacketIcon, ShuttleIcon } from './components/BadmintonIcons';
import { GameOverModal } from './components/GameOverModal';
import { SetupScreen } from './components/SetupScreen';
import { BadmintonEngine } from './game/engine';
import { sound } from './game/sound';
import {
  Difficulty,
  DIFFICULTY_PROFILES,
  GameHudSnapshot,
  GamePhase,
  MatchRecord,
  MatchStats,
  OPPONENT_ROSTER,
  OpponentInfo,
  Side,
  TARGET_SCORE,
} from './game/types';

const STORAGE_NAME_KEY = 'badminton_player_name';
const STORAGE_DIFF_KEY = 'badminton_difficulty';
const STORAGE_HISTORY_KEY = 'badminton_match_history';

function loadSavedHistory(): MatchRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, 10) : [];
  } catch {
    return [];
  }
}

function saveHistory(records: MatchRecord[]): void {
  try {
    localStorage.setItem(STORAGE_HISTORY_KEY, JSON.stringify(records.slice(0, 10)));
  } catch {
    // ignore storage quota errors
  }
}

const INITIAL_HUD: GameHudSnapshot = {
  playerScore: 0,
  aiScore: 0,
  server: 'player',
  phaseNotice: '',
  rallyCount: 0,
  waitingForServe: true,
  lastPointWinner: null,
  lastShotLabel: '',
  stats: {
    playerHits: 0,
    playerSmashes: 0,
    playerMisses: 0,
    aiHits: 0,
    currentRally: 0,
    longestRally: 0,
    startedAt: 0,
  },
  winner: null,
};

export default function App() {
  const [phase, setPhase] = useState<GamePhase>('SETUP');
  const [playerName, setPlayerName] = useState<string>(() => {
    try {
      return localStorage.getItem(STORAGE_NAME_KEY) || '';
    } catch {
      return '';
    }
  });
  const [difficulty, setDifficulty] = useState<Difficulty>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_DIFF_KEY);
      if (saved === 'easy' || saved === 'medium' || saved === 'hard') return saved;
    } catch {
      // ignore
    }
    return 'medium';
  });
  const [opponent, setOpponent] = useState<OpponentInfo>(OPPONENT_ROSTER[0]);
  const [tossHighlight, setTossHighlight] = useState<Side>('player');
  const [tossResult, setTossResult] = useState<Side | null>(null);
  const [hud, setHud] = useState<GameHudSnapshot>(INITIAL_HUD);
  const [history, setHistory] = useState<MatchRecord[]>(loadSavedHistory);
  const [muted, setMuted] = useState<boolean>(() => sound.isMuted());
  const [paused, setPaused] = useState(false);
  const [matchId, setMatchId] = useState(0);

  const [finalResult, setFinalResult] = useState<{
    winner: Side;
    playerScore: number;
    aiScore: number;
    stats: MatchStats;
  } | null>(null);

  // Active button visual feedback state
  const [leftHeld, setLeftHeld] = useState(false);
  const [rightHeld, setRightHeld] = useState(false);
  const [hitFlash, setHitFlash] = useState(false);
  const [jumpFlash, setJumpFlash] = useState(false);

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BadmintonEngine | null>(null);
  const tossTimersRef = useRef<number[]>([]);
  const activePointerSideRef = useRef<Map<number, 'left' | 'right'>>(new Map());

  const clearTossTimers = useCallback(() => {
    tossTimersRef.current.forEach((id) => window.clearTimeout(id));
    tossTimersRef.current = [];
  }, []);

  // Create engine when entering active court phases
  useEffect(() => {
    if (phase !== 'PLAYING' && phase !== 'COIN_TOSS') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new BadmintonEngine(canvas, {
      onHudUpdate: (snapshot) => {
        setHud(snapshot);
      },
      onMatchEnd: (winner, pScore, aScore, stats) => {
        setFinalResult({
          winner,
          playerScore: pScore,
          aiScore: aScore,
          stats,
        });
        setPhase('GAME_OVER');

        const record: MatchRecord = {
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          playerName,
          opponentName: opponent.name,
          difficulty,
          playerScore: pScore,
          aiScore: aScore,
          winner,
          playerHits: stats.playerHits,
          playerSmashes: stats.playerSmashes,
          longestRally: stats.longestRally,
          playedAt: new Date().toISOString(),
        };
        setHistory((prev) => {
          const next = [record, ...prev].slice(0, 10);
          saveHistory(next);
          return next;
        });
      },
    });
    engineRef.current = engine;

    const handleResize = () => engine.resize();
    window.addEventListener('resize', handleResize);

    // Ensure proper size right after layout settles
    const rId = requestAnimationFrame(() => engine.resize());

    return () => {
      cancelAnimationFrame(rId);
      window.removeEventListener('resize', handleResize);
      engine.stopLoop();
      engineRef.current = null;
    };
  }, [phase === 'SETUP' || phase === 'GAME_OVER' ? 'off' : 'on', matchId]);

  // Begin match sequence: random opponent + random first server coin toss
  const beginMatchSequence = useCallback(
    (selectedName: string, selectedDifficulty: Difficulty) => {
      sound.unlock();
      clearTossTimers();

      const chosenOpponent =
        OPPONENT_ROSTER[Math.floor(Math.random() * OPPONENT_ROSTER.length)];
      const chosenServer: Side = Math.random() < 0.5 ? 'player' : 'ai';

      setPlayerName(selectedName);
      setDifficulty(selectedDifficulty);
      setOpponent(chosenOpponent);
      setFinalResult(null);
      setPaused(false);
      setTossResult(null);
      setTossHighlight('player');
      setMatchId((prev) => prev + 1);
      setHud({
        ...INITIAL_HUD,
        server: chosenServer,
        phaseNotice: 'กำลังสุ่มผู้เสิร์ฟก่อน...',
      });

      try {
        localStorage.setItem(STORAGE_NAME_KEY, selectedName);
        localStorage.setItem(STORAGE_DIFF_KEY, selectedDifficulty);
      } catch {
        // ignore
      }

      setPhase('COIN_TOSS');

      // Quick joyful coin-toss animation (~1.4s total)
      const ticks = 6;
      for (let i = 0; i < ticks; i++) {
        const timerId = window.setTimeout(() => {
          setTossHighlight(i % 2 === 0 ? 'player' : 'ai');
          sound.playCoinTick();
        }, i * 145);
        tossTimersRef.current.push(timerId);
      }

      const revealId = window.setTimeout(() => {
        setTossHighlight(chosenServer);
        setTossResult(chosenServer);
        sound.playPoint(chosenServer === 'player');
      }, ticks * 145 + 60);
      tossTimersRef.current.push(revealId);

      const startPlayId = window.setTimeout(() => {
        setPhase('PLAYING');
      }, ticks * 145 + 880);
      tossTimersRef.current.push(startPlayId);
    },
    [clearTossTimers]
  );

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      clearTossTimers();
    };
  }, [clearTossTimers]);

  // Configure and start engine once when entering PLAYING for the current matchId
  useEffect(() => {
    if (phase === 'PLAYING' && engineRef.current && tossResult) {
      engineRef.current.configureMatch(playerName, difficulty, opponent, tossResult);
      engineRef.current.startLoop();
    }
  }, [phase, matchId, tossResult, playerName, difficulty, opponent]);

  // Keyboard controls
  useEffect(() => {
    if (phase !== 'PLAYING') return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'Space', ' '].includes(e.key) || e.code === 'Space') {
        e.preventDefault();
      }
      if (e.repeat && (e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW' || e.code === 'KeyJ')) {
        return;
      }

      const eng = engineRef.current;
      if (!eng) return;

      if (e.code === 'Escape' || e.code === 'KeyP') {
        setPaused((prev) => {
          const next = !prev;
          eng.setPaused(next);
          if (next) {
            eng.resetInput();
            setLeftHeld(false);
            setRightHeld(false);
          }
          return next;
        });
        return;
      }

      if (paused) return;

      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        eng.setMoveLeft(true);
        setLeftHeld(true);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        eng.setMoveRight(true);
        setRightHeld(true);
      } else if (e.code === 'ArrowUp' || e.code === 'KeyW') {
        eng.triggerJump();
        setJumpFlash(true);
        window.setTimeout(() => setJumpFlash(false), 160);
      } else if (e.code === 'Space' || e.code === 'Enter' || e.code === 'KeyJ') {
        eng.triggerHit();
        setHitFlash(true);
        window.setTimeout(() => setHitFlash(false), 160);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      const eng = engineRef.current;
      if (!eng) return;
      if (e.code === 'ArrowLeft' || e.code === 'KeyA') {
        eng.setMoveLeft(false);
        setLeftHeld(false);
      } else if (e.code === 'ArrowRight' || e.code === 'KeyD') {
        eng.setMoveRight(false);
        setRightHeld(false);
      }
    };

    const handleWindowBlur = () => {
      const eng = engineRef.current;
      if (!eng) return;
      eng.resetInput();
      setLeftHeld(false);
      setRightHeld(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('blur', handleWindowBlur);
    return () => {
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('keyup', handleKeyUp);
      window.removeEventListener('blur', handleWindowBlur);
    };
  }, [phase, paused]);

  const handleTogglePause = () => {
    const eng = engineRef.current;
    if (!eng || phase !== 'PLAYING') return;
    setPaused((prev) => {
      const next = !prev;
      eng.setPaused(next);
      if (next) {
        eng.resetInput();
        setLeftHeld(false);
        setRightHeld(false);
      }
      return next;
    });
  };

  const handleToggleMute = () => {
    const next = sound.toggleMute();
    setMuted(next);
  };

  const handleGoHome = () => {
    clearTossTimers();
    engineRef.current?.stopLoop();
    setPaused(false);
    setFinalResult(null);
    setLeftHeld(false);
    setRightHeld(false);
    setPhase('SETUP');
  };

  const handlePlayAgain = () => {
    beginMatchSequence(playerName, difficulty);
  };

  const handleClearHistory = () => {
    setHistory([]);
    saveHistory([]);
  };

  // Multi-touch handlers for Move Left / Move Right buttons
  const bindMoveButton = (dir: 'left' | 'right') => ({
    onPointerDown: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      sound.unlock();
      e.currentTarget.setPointerCapture(e.pointerId);
      activePointerSideRef.current.set(e.pointerId, dir);
      if (dir === 'left') {
        engineRef.current?.setMoveLeft(true);
        setLeftHeld(true);
      } else {
        engineRef.current?.setMoveRight(true);
        setRightHeld(true);
      }
    },
    onPointerUp: (e: React.PointerEvent<HTMLButtonElement>) => {
      e.preventDefault();
      activePointerSideRef.current.delete(e.pointerId);
      if (dir === 'left') {
        engineRef.current?.setMoveLeft(false);
        setLeftHeld(false);
      } else {
        engineRef.current?.setMoveRight(false);
        setRightHeld(false);
      }
    },
    onPointerCancel: () => {
      if (dir === 'left') {
        engineRef.current?.setMoveLeft(false);
        setLeftHeld(false);
      } else {
        engineRef.current?.setMoveRight(false);
        setRightHeld(false);
      }
    },
  });

  const handleJumpPress = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    engineRef.current?.triggerJump();
    setJumpFlash(true);
    window.setTimeout(() => setJumpFlash(false), 160);
  };

  const handleHitPress = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    engineRef.current?.triggerHit();
    setHitFlash(true);
    window.setTimeout(() => setHitFlash(false), 160);
  };

  // Direct court tap support: tap left/center area to nudge/hit, right to swing!
  const handleCanvasPointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (phase !== 'PLAYING' || paused) return;
    sound.unlock();
    const rect = e.currentTarget.getBoundingClientRect();
    const relX = (e.clientX - rect.left) / rect.width;
    if (relX > 0.52) {
      engineRef.current?.triggerHit();
      setHitFlash(true);
      window.setTimeout(() => setHitFlash(false), 160);
    } else if (relX < 0.24) {
      engineRef.current?.setMoveLeft(true);
      setLeftHeld(true);
      activePointerSideRef.current.set(e.pointerId, 'left');
    } else {
      engineRef.current?.setMoveRight(true);
      setRightHeld(true);
      activePointerSideRef.current.set(e.pointerId, 'right');
    }
  };

  const handleCanvasPointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const dir = activePointerSideRef.current.get(e.pointerId);
    if (!dir) return;
    activePointerSideRef.current.delete(e.pointerId);
    if (dir === 'left') {
      engineRef.current?.setMoveLeft(false);
      setLeftHeld(false);
    } else {
      engineRef.current?.setMoveRight(false);
      setRightHeld(false);
    }
  };

  if (phase === 'SETUP') {
    return (
      <SetupScreen
        initialPlayerName={playerName}
        initialDifficulty={difficulty}
        history={history}
        onStart={beginMatchSequence}
        onClearHistory={handleClearHistory}
      />
    );
  }

  return (
    <div className="flex h-[100dvh] w-full flex-col overflow-hidden bg-[#062017] text-white select-none">
      {/* Top Scoreboard HUD */}
      <header className="flex shrink-0 items-center justify-between gap-2 border-b border-emerald-300/15 bg-[#082c1f] px-3 py-2 sm:gap-4 sm:px-5 sm:py-2.5">
        {/* Left utilities */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={handleGoHome}
            title="กลับหน้าตั้งค่า"
            aria-label="กลับหน้าตั้งค่า"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-950/80 text-emerald-100 transition-colors hover:bg-emerald-800/80 hover:text-white"
          >
            <Home className="h-5 w-5" />
          </button>
          <button
            type="button"
            onClick={handleToggleMute}
            title={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
            aria-label={muted ? 'เปิดเสียง' : 'ปิดเสียง'}
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-950/80 text-emerald-100 transition-colors hover:bg-emerald-800/80 hover:text-white"
          >
            {muted ? <VolumeX className="h-5 w-5 text-emerald-300/60" /> : <Volume2 className="h-5 w-5" />}
          </button>
        </div>

        {/* Center Live Scoreboard */}
        <div className="flex min-w-0 flex-1 items-center justify-center gap-2 sm:gap-5">
          {/* Player Side */}
          <div className="flex min-w-0 items-center justify-end gap-2 sm:gap-3">
            <div className="min-w-0 text-right">
              <div className="flex items-center justify-end gap-1.5">
                {hud.server === 'player' && phase === 'PLAYING' && (
                  <ShuttleIcon className="h-4 w-4 shrink-0 text-amber-300" />
                )}
                <span className="truncate font-display text-sm font-bold text-sky-200 sm:text-base">
                  {playerName}
                </span>
              </div>
              <span className="hidden text-[11px] text-emerald-200/65 sm:block">
                {hud.server === 'player' ? 'ฝ่ายเสิร์ฟ' : 'ผู้เล่น'}
              </span>
            </div>
            <div className="min-w-[46px] rounded-xl bg-sky-500/20 px-2.5 py-1 text-center font-display text-2xl font-extrabold text-white tabular-nums sm:min-w-[58px] sm:text-3xl">
              {hud.playerScore}
            </div>
          </div>

          {/* Match Target / Difficulty Separator */}
          <div className="flex shrink-0 flex-col items-center text-center">
            <span className="font-display text-xs font-bold tracking-wider text-amber-300 sm:text-sm">
              VS
            </span>
            <span className="text-[11px] font-medium text-emerald-200/75 whitespace-nowrap">
              {DIFFICULTY_PROFILES[difficulty].label} · {TARGET_SCORE} แต้ม
            </span>
          </div>

          {/* AI Opponent Side */}
          <div className="flex min-w-0 items-center justify-start gap-2 sm:gap-3">
            <div className="min-w-[46px] rounded-xl bg-rose-500/20 px-2.5 py-1 text-center font-display text-2xl font-extrabold text-white tabular-nums sm:min-w-[58px] sm:text-3xl">
              {hud.aiScore}
            </div>
            <div className="min-w-0 text-left">
              <div className="flex items-center gap-1.5">
                <span className="truncate font-display text-sm font-bold text-rose-200 sm:text-base">
                  {opponent.name}
                </span>
                {hud.server === 'ai' && phase === 'PLAYING' && (
                  <ShuttleIcon className="h-4 w-4 shrink-0 text-amber-300" />
                )}
              </div>
              <span className="hidden text-[11px] text-emerald-200/65 sm:block">
                {hud.server === 'ai' ? 'ฝ่ายเสิร์ฟ' : 'คู่แข่ง AI'}
              </span>
            </div>
          </div>
        </div>

        {/* Right utilities */}
        <div className="flex items-center gap-1.5 shrink-0">
          {phase === 'PLAYING' && (
            <button
              type="button"
              onClick={handleTogglePause}
              title={paused ? 'เล่นต่อ' : 'หยุดชั่วคราว'}
              aria-label={paused ? 'เล่นต่อ' : 'หยุดชั่วคราว'}
              className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-950/80 text-emerald-100 transition-colors hover:bg-emerald-800/80 hover:text-white"
            >
              {paused ? <Play className="h-5 w-5 fill-current" /> : <Pause className="h-5 w-5" />}
            </button>
          )}
          <button
            type="button"
            onClick={handlePlayAgain}
            title="เริ่มเกมใหม่"
            aria-label="เริ่มเกมใหม่"
            className="flex h-10 w-10 items-center justify-center rounded-xl bg-emerald-950/80 text-emerald-100 transition-colors hover:bg-emerald-800/80 hover:text-white"
          >
            <RotateCcw className="h-5 w-5" />
          </button>
        </div>
      </header>

      {/* Main 2D Badminton Court Viewport */}
      <main className="relative flex min-h-0 flex-1 items-center justify-center bg-[#07241a]">
        <canvas
          ref={canvasRef}
          onPointerDown={handleCanvasPointerDown}
          onPointerUp={handleCanvasPointerUp}
          onPointerCancel={handleCanvasPointerUp}
          className="h-full w-full touch-none"
          aria-label="สนามแข่งขันแบดมินตัน 2D"
        />

        {/* Subtle status caption (serve prompt or point notice) above court floor */}
        {phase === 'PLAYING' && !paused && hud.phaseNotice && (
          <div className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full bg-[#062017]/82 px-4 py-1.5 text-center font-display text-sm font-semibold text-amber-200 backdrop-blur-sm sm:text-base whitespace-nowrap">
            {hud.phaseNotice}
          </div>
        )}

        {/* Quiet rally readout in upper corner during long rallies */}
        {phase === 'PLAYING' && hud.rallyCount >= 3 && (
          <div className="pointer-events-none absolute top-3 right-4 font-display text-sm font-semibold text-emerald-100/85 tabular-nums">
            แรลลี่ {hud.rallyCount}
          </div>
        )}

        {/* Random Server Coin Toss Overlay */}
        {phase === 'COIN_TOSS' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#041a12]/70 p-4 backdrop-blur-sm">
            <div className="w-full max-w-md animate-pop-in rounded-3xl border border-amber-300/35 bg-[#0a3827] p-6 text-center shadow-2xl sm:p-8">
              <p className="font-display text-sm font-semibold text-amber-300">
                {tossResult ? 'ผลการสุ่มผู้เสิร์ฟ' : 'กำลังสุ่มเลือกผู้เสิร์ฟก่อน...'}
              </p>

              <div className="mt-5 grid grid-cols-2 gap-3">
                <div
                  className={`rounded-2xl border-2 px-3 py-4 transition-all duration-150 ${
                    tossHighlight === 'player'
                      ? 'border-amber-400 bg-sky-500/25 scale-[1.03]'
                      : 'border-emerald-200/15 bg-[#062419]/70 opacity-65'
                  }`}
                >
                  <ShuttleIcon className="mx-auto mb-1.5 h-7 w-7 text-amber-300" />
                  <p className="truncate font-display text-lg font-bold text-white">
                    {playerName}
                  </p>
                  <p className="text-xs text-sky-200">ผู้เล่น</p>
                </div>

                <div
                  className={`rounded-2xl border-2 px-3 py-4 transition-all duration-150 ${
                    tossHighlight === 'ai'
                      ? 'border-amber-400 bg-rose-500/25 scale-[1.03]'
                      : 'border-emerald-200/15 bg-[#062419]/70 opacity-65'
                  }`}
                >
                  <ShuttleIcon className="mx-auto mb-1.5 h-7 w-7 text-rose-300" />
                  <p className="truncate font-display text-lg font-bold text-white">
                    {opponent.name}
                  </p>
                  <p className="text-xs text-rose-200">คู่แข่ง AI</p>
                </div>
              </div>

              <p className="mt-5 font-display text-xl font-extrabold text-white">
                {tossResult === 'player'
                  ? `${playerName} ได้เสิร์ฟก่อน!`
                  : tossResult === 'ai'
                  ? `${opponent.name} ได้เสิร์ฟก่อน!`
                  : 'เตรียมพร้อมลงสนาม...'}
              </p>
            </div>
          </div>
        )}

        {/* Pause Overlay */}
        {paused && phase === 'PLAYING' && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-[#041a12]/72 p-4 backdrop-blur-sm">
            <div className="w-full max-w-xs animate-pop-in rounded-3xl border border-emerald-300/25 bg-[#0a3827] p-6 text-center shadow-2xl">
              <h2 className="font-display text-2xl font-extrabold text-white">
                หยุดพักชั่วคราว
              </h2>
              <p className="mt-1 text-sm text-emerald-100/80">
                {playerName} {hud.playerScore} - {hud.aiScore} {opponent.name}
              </p>
              <div className="mt-5 flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleTogglePause}
                  className="flex min-h-[48px] w-full items-center justify-center gap-2 rounded-xl bg-amber-400 px-5 py-2.5 font-display text-lg font-bold text-[#062419] hover:bg-amber-300"
                >
                  <Play className="h-5 w-5 fill-current" />
                  <span>เล่นต่อ</span>
                </button>
                <button
                  type="button"
                  onClick={handleGoHome}
                  className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200/20 px-5 py-2 font-display text-base font-semibold text-emerald-100 hover:bg-emerald-900/60"
                >
                  <Home className="h-4 w-4" />
                  <span>กลับหน้าตั้งค่า</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </main>

      {/* Ergonomic Bottom Controls (Touch + Mouse + Keyboard Hint) */}
      <footer className="shrink-0 border-t border-emerald-300/15 bg-[#082c1f] px-3 py-2.5 sm:px-6 sm:py-3">
        <div className="mx-auto flex w-full max-w-5xl items-center justify-between gap-3">
          {/* Move Left / Right */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              {...bindMoveButton('left')}
              aria-label="เคลื่อนที่ไปทางซ้าย"
              className={`game-touch-btn flex min-h-[58px] min-w-[72px] flex-col items-center justify-center rounded-2xl border px-4 py-2 font-display font-bold transition-transform duration-75 sm:min-h-[62px] sm:min-w-[116px] sm:flex-row sm:gap-2 ${
                leftHeld
                  ? 'scale-95 border-amber-300 bg-emerald-600 text-white'
                  : 'border-emerald-300/25 bg-[#0d4631] text-emerald-50 hover:bg-[#11573d]'
              }`}
            >
              <ArrowLeft className="h-6 w-6" />
              <span className="text-xs sm:text-base">ซ้าย</span>
            </button>

            <button
              type="button"
              {...bindMoveButton('right')}
              aria-label="เคลื่อนที่ไปทางขวา"
              className={`game-touch-btn flex min-h-[58px] min-w-[72px] flex-col items-center justify-center rounded-2xl border px-4 py-2 font-display font-bold transition-transform duration-75 sm:min-h-[62px] sm:min-w-[116px] sm:flex-row sm:gap-2 ${
                rightHeld
                  ? 'scale-95 border-amber-300 bg-emerald-600 text-white'
                  : 'border-emerald-300/25 bg-[#0d4631] text-emerald-50 hover:bg-[#11573d]'
              }`}
            >
              <ArrowRight className="h-6 w-6" />
              <span className="text-xs sm:text-base">ขวา</span>
            </button>
          </div>

          {/* Center keyboard hint (desktop only, quiet unboxed metadata) */}
          <p className="hidden text-center text-xs text-emerald-200/70 lg:block">
            คีย์บอร์ด: ← / → หรือ A / D เคลื่อนที่ · ↑ / W กระโดด · Space ตีลูก
          </p>

          {/* Jump & HIT Buttons */}
          <div className="flex items-center gap-2 sm:gap-3">
            <button
              type="button"
              onPointerDown={handleJumpPress}
              aria-label="กระโดด"
              className={`game-touch-btn flex min-h-[58px] min-w-[78px] flex-col items-center justify-center rounded-2xl border px-4 py-2 font-display font-bold transition-transform duration-75 sm:min-h-[62px] sm:min-w-[126px] sm:flex-row sm:gap-2 ${
                jumpFlash
                  ? 'scale-95 border-sky-200 bg-sky-500 text-white'
                  : 'border-sky-300/35 bg-sky-600/30 text-sky-100 hover:bg-sky-500/40'
              }`}
            >
              <ArrowUp className="h-6 w-6" />
              <span className="text-xs sm:text-base">กระโดด</span>
            </button>

            <button
              type="button"
              onPointerDown={handleHitPress}
              aria-label="ตีลูกแบดมินตัน"
              className={`game-touch-btn flex min-h-[58px] min-w-[96px] flex-col items-center justify-center rounded-2xl px-5 py-2 font-display font-extrabold text-[#062419] shadow-lg transition-transform duration-75 sm:min-h-[62px] sm:min-w-[152px] sm:flex-row sm:gap-2 ${
                hitFlash
                  ? 'scale-95 bg-amber-200'
                  : 'bg-amber-400 hover:bg-amber-300'
              }`}
            >
              <RacketIcon className="h-6 w-6 text-[#062419]" />
              <span className="text-sm sm:text-lg">ตีลูก HIT</span>
            </button>
          </div>
        </div>
      </footer>

      {/* WIN OVER Modal */}
      {phase === 'GAME_OVER' && finalResult && (
        <GameOverModal
          winner={finalResult.winner}
          playerName={playerName}
          opponentName={opponent.name}
          difficulty={difficulty}
          playerScore={finalResult.playerScore}
          aiScore={finalResult.aiScore}
          stats={finalResult.stats}
          onPlayAgain={handlePlayAgain}
          onChangeSetup={handleGoHome}
        />
      )}
    </div>
  );
}
