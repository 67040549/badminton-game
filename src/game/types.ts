export type GamePhase = 'SETUP' | 'COIN_TOSS' | 'PLAYING' | 'GAME_OVER';

export type Difficulty = 'easy' | 'medium' | 'hard';

export type Side = 'player' | 'ai';

export interface DifficultyProfile {
  id: Difficulty;
  label: string;
  englishLabel: string;
  summary: string;
  aiSpeed: number;
  aiJumpChance: number;
  aiReactionDelay: number;
  aiErrorRange: number;
  aiSmashChance: number;
  shuttleSpeedScale: number;
}

export const DIFFICULTY_PROFILES: Record<Difficulty, DifficultyProfile> = {
  easy: {
    id: 'easy',
    label: 'ง่าย',
    englishLabel: 'Easy',
    summary: 'ลูกช้าลง AI เคลื่อนที่สบายๆ เหมาะสำหรับเริ่มต้น',
    aiSpeed: 300,
    aiJumpChance: 0.14,
    aiReactionDelay: 0.24,
    aiErrorRange: 62,
    aiSmashChance: 0.12,
    shuttleSpeedScale: 0.88,
  },
  medium: {
    id: 'medium',
    label: 'ปานกลาง',
    englishLabel: 'Medium',
    summary: 'จังหวะกำลังสนุก AI รับส่งลูกแม่นยำขึ้น',
    aiSpeed: 405,
    aiJumpChance: 0.38,
    aiReactionDelay: 0.12,
    aiErrorRange: 30,
    aiSmashChance: 0.36,
    shuttleSpeedScale: 1.0,
  },
  hard: {
    id: 'hard',
    label: 'ยาก',
    englishLabel: 'Hard',
    summary: 'เกมไวท้าทาย AI กระโดดตบและวิ่งรับลูกเก่ง',
    aiSpeed: 505,
    aiJumpChance: 0.65,
    aiReactionDelay: 0.04,
    aiErrorRange: 10,
    aiSmashChance: 0.62,
    shuttleSpeedScale: 1.12,
  },
};

export const OPPONENT_ROSTER = [
  { name: 'น้องต้นกล้า', jersey: '#ef4444', accent: '#fca5a5', band: '#fef08a' },
  { name: 'พี่มินท์', jersey: '#f97316', accent: '#fdba74', band: '#ffffff' },
  { name: 'โค้ชภูผา', jersey: '#e11d48', accent: '#fda4af', band: '#fde68a' },
  { name: 'กัปตันฟ้า', jersey: '#8b5cf6', accent: '#c4b5fd', band: '#ffffff' },
  { name: 'น้องซันนี่', jersey: '#dc2626', accent: '#fecaca', band: '#38bdf8' },
] as const;

export interface OpponentInfo {
  name: string;
  jersey: string;
  accent: string;
  band: string;
}

export const TARGET_SCORE = 21;

// Logical virtual canvas coordinates (16:9)
export const WORLD_WIDTH = 1280;
export const WORLD_HEIGHT = 720;
export const COURT_FLOOR_Y = 612;
export const COURT_LEFT = 86;
export const COURT_RIGHT = 1194;
export const NET_X = WORLD_WIDTH / 2;
export const NET_TOP_Y = 428;
export const NET_HALF_WIDTH = 7;

export const PLAYER_GRAVITY = 2250;
export const PLAYER_JUMP_VELOCITY = -790;
export const PLAYER_SPEED = 475;
export const PLAYER_WIDTH = 44;
export const PLAYER_HEIGHT = 112;

export const SHUTTLE_GRAVITY = 1080;
export const SHUTTLE_DRAG = 1.62;
export const SHUTTLE_RADIUS = 13;

export interface MatchStats {
  playerHits: number;
  playerSmashes: number;
  playerMisses: number;
  aiHits: number;
  currentRally: number;
  longestRally: number;
  startedAt: number;
}

export interface MatchRecord {
  id: string;
  playerName: string;
  opponentName: string;
  difficulty: Difficulty;
  playerScore: number;
  aiScore: number;
  winner: Side;
  playerHits: number;
  playerSmashes: number;
  longestRally: number;
  playedAt: string;
}

export interface GameHudSnapshot {
  playerScore: number;
  aiScore: number;
  server: Side;
  phaseNotice: string;
  rallyCount: number;
  waitingForServe: boolean;
  lastPointWinner: Side | null;
  lastShotLabel: string;
  stats: MatchStats;
  winner: Side | null;
}

export interface PlayerEntity {
  side: Side;
  x: number;
  y: number; // feet y position on or above COURT_FLOOR_Y
  vx: number;
  vy: number;
  facing: 1 | -1;
  grounded: boolean;
  swingTimer: number; // >0 while swinging
  swingDuration: number;
  swingCooldown: number;
  swingType: 'clear' | 'smash' | 'serve';
  runCycle: number;
  aiTargetX: number;
  aiReactionTimer: number;
  aiShouldJump: boolean;
  aiHitCooldown: number;
  hitFlash: number;
}

export interface ShuttleTrailPoint {
  x: number;
  y: number;
  alpha: number;
  isSmash: boolean;
}

export interface ShuttleEntity {
  x: number;
  y: number;
  vx: number;
  vy: number;
  angle: number;
  active: boolean; // false when waiting to be served
  inFlight: boolean; // false during point pause
  lastHitter: Side | null;
  isSmash: boolean;
  hitBySideThisCrossing: Side | null;
  netClipped: boolean;
  trail: ShuttleTrailPoint[];
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
}

export interface CalloutText {
  text: string;
  subtext?: string;
  x: number;
  y: number;
  color: string;
  life: number;
  maxLife: number;
  scale: number;
}
