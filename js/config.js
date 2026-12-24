export const MAP_SIZE = 100;            // celle per lato, 1 cella = 1 unità
export const HALF = MAP_SIZE / 2;
export const BASES = { blue: { x: -40, z: 0 }, red: { x: 40, z: 0 } };
export const BASE_RADIUS = 4.5;
export const CAPTURE_TIME = 90;         // secondi per conquistare con un solo attaccante
export const MATCH_LIMIT = 15 * 60;     // durata massima
export const AI_ADVANCE_DELAY = 20;     // il nemico attende prima di avanzare
export const TEAM_UNITS = 8;
export const FORMATION_SPACING = 1.5;

export const SOLDIER = {
    maxHealth: 100,
    radius: 0.38,
    walkSpeed: 2.2,
    sightRange: 24,
    fireRange: 18,
    fireCooldown: 0.85,
    eyeStand: 1.45,
    eyeCover: 0.9,
    suppressTime: 2.5,
    downedTime: 20,
    rescueTime: 3,
    rescueRange: 1.6,
    reviveHealth: 35,
};

export const fmtTime = t =>
    `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
