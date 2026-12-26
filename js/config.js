// Core tuning constants for NIGHTLINE 3D Endless Runner

export const CONFIG = {
  // Lanes
  LANE_WIDTH: 3.3,
  LANE_COUNT: 3,
  LANE_POSITIONS: [-3.3, 0, 3.3],
  LANE_SWITCH_SPEED: 15.5,

  // Track & Environment Pooling
  CHUNK_LENGTH: 40,
  CHUNK_COUNT: 6, // 240 units of continuous track ahead
  TRACK_BASE_Y: 0,
  PLATFORM_X: 6.85,
  PLATFORM_WIDTH: 4.1,
  PLATFORM_HEIGHT: 0.92,

  // Speed & Difficulty
  BASE_SPEED: 20,
  MAX_SPEED: 46,
  SPEED_ACCEL: 0.42, // units/sec^2

  // Physics
  JUMP_VELOCITY: 13.8,
  GRAVITY: 35,
  FAST_FALL_GRAVITY: 68,
  SLIDE_DURATION: 0.68,

  // Camera
  CAM_HEIGHT: 4.15,
  CAM_DISTANCE: 7.4,
  CAM_LOOK_AHEAD: 12,
  CAM_BASE_FOV: 58,
  CAM_MAX_FOV: 73,

  // Player Collision & Stumble
  PLAYER_WIDTH: 0.66,
  PLAYER_HEIGHT_RUN: 1.72,
  PLAYER_HEIGHT_SLIDE: 0.78,
  STUMBLE_WINDOW: 4.5, // seconds before graze resets

  // Power-ups
  MAGNET_DURATION: 9.0,
  MAGNET_RADIUS: 8.5,
  SHIELD_DURATION: 11.0,

  // Scoring
  COIN_SCORE: 10,
  DISTANCE_SCORE_RATE: 2.4,
  STORAGE_KEY: 'nightline_high_score_v1',

  // Atmosphere
  FOG_COLOR: 0x111827,
  FOG_DENSITY: 0.0112,
};
