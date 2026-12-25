import { RotateCcw, Settings2, Trophy } from 'lucide-react';
import {
  Difficulty,
  DIFFICULTY_PROFILES,
  MatchStats,
  Side,
} from '../game/types';
import { ShuttleIcon } from './BadmintonIcons';

interface GameOverModalProps {
  winner: Side;
  playerName: string;
  opponentName: string;
  difficulty: Difficulty;
  playerScore: number;
  aiScore: number;
  stats: MatchStats;
  onPlayAgain: () => void;
  onChangeSetup: () => void;
}

export function GameOverModal({
  winner,
  playerName,
  opponentName,
  difficulty,
  playerScore,
  aiScore,
  stats,
  onPlayAgain,
  onChangeSetup,
}: GameOverModalProps) {
  const playerWon = winner === 'player';

  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center bg-[#041911]/82 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="win-over-title"
    >
      <div className="w-full max-w-md animate-pop-in rounded-3xl border border-emerald-300/25 bg-[#0a3827] p-6 text-center shadow-2xl sm:p-8">
        <div className="mx-auto mb-3 flex h-16 w-16 items-center justify-center rounded-full bg-amber-400/15 text-amber-300">
          {playerWon ? (
            <Trophy className="h-9 w-9" />
          ) : (
            <ShuttleIcon className="h-9 w-9 text-rose-300" />
          )}
        </div>

        <p className="font-display text-sm font-bold tracking-[0.2em] text-amber-300">
          WIN OVER
        </p>
        <h2
          id="win-over-title"
          className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl"
        >
          {playerWon ? `${playerName} ชนะ!` : `${opponentName} ชนะ!`}
        </h2>
        <p className="mt-1 text-sm text-emerald-100/80">
          {playerWon
            ? 'ยอดเยี่ยมมาก! คุณเป็นฝ่ายทำครบ 21 แต้มก่อน'
            : 'สู้ได้ดีมาก! ลองแก้มืออีกครั้งได้เลย'}
        </p>

        {/* Winner / Loser Final Scoreboard */}
        <div className="mt-6 grid grid-cols-[1fr_auto_1fr] items-center gap-3 border-y border-emerald-200/15 py-5">
          <div>
            <p className="truncate font-display text-sm font-semibold text-sky-200">
              {playerName}
            </p>
            <p className="font-display text-5xl font-extrabold text-white tabular-nums">
              {playerScore}
            </p>
            <p
              className={`mt-1 text-xs font-semibold ${
                playerWon ? 'text-emerald-300' : 'text-emerald-200/55'
              }`}
            >
              {playerWon ? 'ผู้ชนะ' : 'ผู้แพ้'}
            </p>
          </div>

          <span className="font-display text-2xl font-bold text-emerald-300/60">
            -
          </span>

          <div>
            <p className="truncate font-display text-sm font-semibold text-rose-200">
              {opponentName}
            </p>
            <p className="font-display text-5xl font-extrabold text-white tabular-nums">
              {aiScore}
            </p>
            <p
              className={`mt-1 text-xs font-semibold ${
                !playerWon ? 'text-emerald-300' : 'text-emerald-200/55'
              }`}
            >
              {!playerWon ? 'ผู้ชนะ' : 'ผู้แพ้'}
            </p>
          </div>
        </div>

        {/* Summary Metrics (clean unboxed grid with tabular numerals) */}
        <div className="mt-5 grid grid-cols-3 gap-2 text-center">
          <div>
            <p className="text-xs text-emerald-200/70">ความยาก</p>
            <p className="mt-0.5 font-display text-base font-bold text-white">
              {DIFFICULTY_PROFILES[difficulty].label}
            </p>
          </div>
          <div>
            <p className="text-xs text-emerald-200/70">ตีโดนทั้งหมด</p>
            <p className="mt-0.5 font-display text-base font-bold text-white tabular-nums">
              {stats.playerHits} ครั้ง
            </p>
          </div>
          <div>
            <p className="text-xs text-emerald-200/70">ตบแรง / แรลลี่</p>
            <p className="mt-0.5 font-display text-base font-bold text-white tabular-nums">
              {stats.playerSmashes} / {stats.longestRally}
            </p>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-7 flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex min-h-[54px] w-full items-center justify-center gap-2 rounded-2xl bg-amber-400 px-6 py-3 font-display text-xl font-extrabold text-[#062419] shadow-lg transition-all duration-150 hover:bg-amber-300 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/60"
          >
            <RotateCcw className="h-5 w-5" />
            <span>Play Again · เล่นอีกครั้ง</span>
          </button>

          <button
            type="button"
            onClick={onChangeSetup}
            className="flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl border border-emerald-200/20 px-5 py-2.5 font-display text-base font-semibold text-emerald-100 transition-colors hover:bg-emerald-900/60 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-300"
          >
            <Settings2 className="h-4 w-4" />
            <span>เปลี่ยนชื่อ / ความยาก</span>
          </button>
        </div>
      </div>
    </div>
  );
}
