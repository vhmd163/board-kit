export const O_AN_QUAN_GAME_TYPE = 'o-an-quan';

export const BOARD_SIZE = 12;
export const QUAN_INDICES = [0, 6] as const;
export const QUAN_CAPTURE_BONUS_SCORE = 10;

export const PLAYER_DAN_INDICES = {
  0: [1, 2, 3, 4, 5],
  1: [7, 8, 9, 10, 11]
} as const;

export const DEFAULT_O_AN_QUAN_CONFIG = {
  initialDanStones: 5,
  initialQuanStones: 10,
  maxTurns: 300
} as const;
