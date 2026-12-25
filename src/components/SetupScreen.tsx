import { FormEvent, useState } from 'react';
import { Play, Trash2, Trophy } from 'lucide-react';
import {
  Difficulty,
  DIFFICULTY_PROFILES,
  MatchRecord,
  TARGET_SCORE,
} from '../game/types';
import { RacketIcon, ShuttleIcon } from './BadmintonIcons';

const HERO_COURT_IMG = '/src/assets/images/badminton_hero_court_1798195314246.jpg';
const RACKET_EMBLEM_IMG = '/src/assets/images/badminton_racket_emblem_1798195314052.jpg';

const DIFFICULTY_OPTIONS: Difficulty[] = ['easy', 'medium', 'hard'];

interface SetupScreenProps {
  initialPlayerName: string;
  initialDifficulty: Difficulty;
  history: MatchRecord[];
  onStart: (playerName: string, difficulty: Difficulty) => void;
  onClearHistory: () => void;
}

export function SetupScreen({
  initialPlayerName,
  initialDifficulty,
  history,
  onStart,
  onClearHistory,
}: SetupScreenProps) {
  const [name, setName] = useState(initialPlayerName);
  const [difficulty, setDifficulty] = useState<Difficulty>(initialDifficulty);
  const [error, setError] = useState('');
  const [emblemFailed, setEmblemFailed] = useState(false);

  const selectedProfile = DIFFICULTY_PROFILES[difficulty];
  const winsCount = history.filter((h) => h.winner === 'player').length;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = name.trim();
    if (!trimmed) {
      setError('กรุณากรอกชื่อผู้เล่นก่อนเริ่มแข่งขัน');
      return;
    }
    setError('');
    onStart(trimmed.slice(0, 18), difficulty);
  };

  return (
    <div className="relative min-h-screen w-full overflow-hidden bg-[#082c1f] text-white flex flex-col">
      {/* Stadium hero backdrop image with rich emerald contrast scrim */}
      <div className="pointer-events-none absolute inset-0 overflow-hidden">
        <img
          src={HERO_COURT_IMG}
          alt="สนามแบดมินตันสีเขียวพร้อมตาข่ายและลูกแบด"
          referrerPolicy="no-referrer"
          className="h-full w-full object-cover object-center opacity-55"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#062117]/80 via-[#082c1f]/75 to-[#062017]/95" />
      </div>

      <main className="relative z-10 mx-auto flex w-full max-w-4xl flex-1 flex-col items-center justify-center px-4 py-8 sm:px-6 sm:py-10">
        {/* Emblem + Game Title */}
        <div className="mb-6 flex flex-col items-center text-center animate-pop-in">
          <div className="mb-4 h-20 w-20 sm:h-24 sm:w-24 overflow-hidden rounded-2xl border-2 border-amber-400/70 bg-[#0b3d2a] shadow-xl flex items-center justify-center">
            {!emblemFailed ? (
              <img
                src={RACKET_EMBLEM_IMG}
                alt="ไม้แบดมินตันไขว้และลูกขนไก่"
                referrerPolicy="no-referrer"
                onError={() => setEmblemFailed(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <RacketIcon className="h-12 w-12 text-amber-300" />
            )}
          </div>

          <h1
            className="font-display text-4xl font-extrabold tracking-tight text-white sm:text-5xl md:text-6xl"
            style={{ textWrap: 'balance' }}
          >
            แบดมินตันแชมป์
          </h1>
          <p className="mt-2 text-sm text-emerald-100/90 sm:text-base">
            แข่งจริง 1 ต่อ 1 · ครบ {TARGET_SCORE} แต้มชนะ · สุ่มผู้เสิร์ฟก่อนเริ่มเกม
          </p>
        </div>

        {/* Single Setup Panel (no nested bordered boxes) */}
        <form
          onSubmit={handleSubmit}
          noValidate
          className="w-full max-w-xl rounded-3xl border border-emerald-400/20 bg-[#0a3626]/90 p-6 shadow-2xl backdrop-blur-md sm:p-8"
        >
          {/* Player Name */}
          <div>
            <label
              htmlFor="player-name"
              className="mb-2 flex items-center gap-2 font-display text-base font-semibold text-white"
            >
              <ShuttleIcon className="h-5 w-5 text-amber-300" />
              ชื่อผู้เล่น
            </label>
            <input
              id="player-name"
              type="text"
              maxLength={18}
              value={name}
              onChange={(e) => {
                setName(e.target.value);
                if (error) setError('');
              }}
              placeholder="กรอกชื่อของคุณ เช่น มิกกี้, ฟ้าใส"
              autoComplete="nickname"
              className="w-full rounded-xl border border-emerald-300/30 bg-[#062419] px-4 py-3.5 text-base font-medium text-white placeholder:text-emerald-200/45 focus:border-amber-400 focus:outline-none focus:ring-2 focus:ring-amber-400/35"
            />
            {error && (
              <p role="alert" className="mt-2 text-sm font-medium text-amber-300">
                {error}
              </p>
            )}
          </div>

          {/* Difficulty Selection (single-select only 1) */}
          <div className="mt-6">
            <span className="mb-2 block font-display text-base font-semibold text-white">
              เลือกระดับความยาก (เลือกได้ 1 ระดับ)
            </span>
            <div
              role="radiogroup"
              aria-label="เลือกระดับความยาก"
              className="grid grid-cols-3 gap-2 rounded-2xl bg-[#062419] p-1.5"
            >
              {DIFFICULTY_OPTIONS.map((id) => {
                const profile = DIFFICULTY_PROFILES[id];
                const isSelected = difficulty === id;
                return (
                  <button
                    key={id}
                    type="button"
                    role="radio"
                    aria-checked={isSelected}
                    onClick={() => setDifficulty(id)}
                    className={`min-h-[48px] rounded-xl px-3 py-2.5 font-display text-base font-semibold transition-all duration-150 whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-amber-400 ${
                      isSelected
                        ? 'bg-emerald-500 text-[#052318] shadow-md'
                        : 'text-emerald-100/80 hover:bg-emerald-900/60 hover:text-white'
                    }`}
                  >
                    {profile.label}
                  </button>
                );
              })}
            </div>
            <p className="mt-2.5 text-sm text-emerald-100/80">
              {selectedProfile.summary}
            </p>
          </div>

          {/* Match Summary Line */}
          <div className="mt-5 flex flex-wrap items-center justify-center gap-x-3 gap-y-1 border-t border-emerald-300/15 pt-4 text-xs font-medium text-emerald-200/85 sm:text-sm">
            <span>กติกา: ใครถึง {TARGET_SCORE} แต้มก่อนชนะ</span>
            <span aria-hidden="true">·</span>
            <span>ควบคุม: ซ้าย / ขวา / กระโดด / ตีลูก</span>
          </div>

          {/* Giant START Button */}
          <button
            type="submit"
            className="mt-6 flex min-h-[62px] w-full items-center justify-center gap-3 rounded-2xl bg-amber-400 px-8 py-4 font-display text-2xl font-extrabold text-[#062419] shadow-lg transition-all duration-150 hover:bg-amber-300 active:scale-[0.985] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-amber-200/70"
          >
            <Play className="h-7 w-7 fill-current" />
            <span>START · เริ่มแข่งขัน</span>
          </button>
        </form>

        {/* Compact Recent Match History (localStorage) */}
        {history.length > 0 && (
          <section className="mt-6 w-full max-w-xl border-t border-emerald-200/15 pt-4">
            <div className="mb-2 flex items-center justify-between text-sm text-emerald-100/85">
              <div className="flex items-center gap-2 font-display font-semibold">
                <Trophy className="h-4 w-4 text-amber-300" />
                <span>สถิติล่าสุด</span>
                <span className="font-normal text-emerald-200/70 tabular-nums">
                  · ชนะ {winsCount} จาก {history.length} เกม
                </span>
              </div>
              <button
                type="button"
                onClick={onClearHistory}
                className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs text-emerald-200/75 transition-colors hover:bg-emerald-900/60 hover:text-white"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>ล้างสถิติ</span>
              </button>
            </div>
            <div className="divide-y divide-emerald-200/10 text-sm">
              {history.slice(0, 3).map((rec) => (
                <div
                  key={rec.id}
                  className="flex items-center justify-between py-2 text-emerald-50/90"
                >
                  <div className="flex min-w-0 items-center gap-2">
                    <span className="truncate font-medium">{rec.playerName}</span>
                    <span className="text-emerald-200/50">พบ</span>
                    <span className="truncate text-emerald-100/80">{rec.opponentName}</span>
                  </div>
                  <div className="flex shrink-0 items-center gap-2.5 tabular-nums">
                    <span className="text-xs text-emerald-200/70">
                      {DIFFICULTY_PROFILES[rec.difficulty].label}
                    </span>
                    <span className="font-display font-bold">
                      {rec.playerScore} - {rec.aiScore}
                    </span>
                    <span
                      className={`text-xs font-semibold ${
                        rec.winner === 'player' ? 'text-emerald-300' : 'text-rose-300'
                      }`}
                    >
                      {rec.winner === 'player' ? 'ชนะ' : 'แพ้'}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
