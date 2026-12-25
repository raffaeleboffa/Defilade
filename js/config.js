export const MAP_SIZE = 400;
export const HALF = MAP_SIZE / 2;
export const BASES = { blue: { x: -130, z: 0 }, red: { x: 130, z: 0 } };
export const BASE_RADIUS = 6;
export const CAPTURE_TIME = 120;
export const MATCH_LIMIT = 40 * 60;
export const AI_ADVANCE_DELAY = 1e9; // il nemico è guidato da tactics.js
export const TEAM_UNITS = 12;
export const FORMATION_SPACING = 1.8;
export const SOLDIER = { maxHealth: 100, radius: 0.38, walkSpeed: 2.8, sightRange: 28, fireRange: 21,
    fireCooldown: 0.85, eyeStand: 1.45, eyeCover: 0.9, suppressTime: 2.5, downedTime: 30,
    rescueTime: 3, rescueRange: 1.6, reviveHealth: 40 };
export const fmtTime = t => `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
