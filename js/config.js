// Core tuning constants for NIGHTLINE 3D Endless Runner (Daytime Realism Edition)

export const CONFIG = {
  // Lanes
  LANE_WIDTH: 3.3,
  LANE_COUNT: 3,
  LANE_POSITIONS: [-3.3, 0, 3.3],
  LANE_SWITCH_SPEED: 16.0,

  // Track & Environment Pooling
  CHUNK_LENGTH: 40,
  CHUNK_COUNT: 6, // 240 units of continuous track ahead
  TRACK_BASE_Y: 0,
  PLATFORM_X: 6.85,
  PLATFORM_WIDTH: 4.1,
  PLATFORM_HEIGHT: 0.92,

  // Speed & Difficulty
  BASE_SPEED: 20,
  MAX_SPEED: 48,
  SPEED_ACCEL: 0.44, // units/sec^2

  // Physics
  JUMP_VELOCITY: 14.0,
  GRAVITY: 35,
  FAST_FALL_GRAVITY: 72,
  SLIDE_DURATION: 0.68,

  // Camera
  CAM_HEIGHT: 4.05,
  CAM_DISTANCE: 7.3,
  CAM_LOOK_AHEAD: 12.5,
  CAM_BASE_FOV: 58,
  CAM_MAX_FOV: 74,

  // Player Collision & Stumble
  PLAYER_WIDTH: 0.64,
  PLAYER_HEIGHT_RUN: 1.74,
  PLAYER_HEIGHT_SLIDE: 0.78,
  STUMBLE_WINDOW: 3.0, // seconds before second hit ends the run

  // Near-Miss Bonus
  NEAR_MISS_BONUS: 50,
  NEAR_MISS_LATERAL_MAX: 3.65,

  // Power-ups
  MAGNET_DURATION: 10.0,
  MAGNET_RADIUS: 11.5, // pulls across all 3 lanes
  SHIELD_DURATION: 11.0,

  // Dynamic Zones (meters per zone)
  ZONE_LENGTH: 400,

  // Scoring & Persistence
  COIN_SCORE: 10,
  DISTANCE_SCORE_RATE: 2.4,
  STORAGE_KEY: 'nightline_high_score_v1',
  COINS_STORAGE_KEY: 'nightline_total_coins_v1',

  // Animation Sync
  JUMP_AIR_TIME: 0.8,

  // Daytime Atmosphere Base
  FOG_COLOR: 0xaed0f0,
  FOG_DENSITY: 0.0068,
};
