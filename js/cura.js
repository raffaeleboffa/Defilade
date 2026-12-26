// Un ferito sotto il fuoco sceglie UN riparo, ci va e resta lì a curarsi.
export function recover(game, s, dt) {
    const d = s.userData;
    if (d.manual || d.possessed || d.busy || d.carry || (d.order && !d.order.auto)) { d.cura = null; return false; }
    if (!d.cura) {
        if (d.health >= 70 || !(d.suppressed > 0 || d.enemy)) return false;
        const threat = d.enemy?.position || d.threat;
        d.cura = { spot: (threat && game.bestCover?.(s, threat)) || s.position.clone(), t: 0 };
        d.path = null;
    }
    const c = d.cura;
    d.fireCd -= dt;
    d.repathCd -= dt;
    d.suppressed = Math.max(0, d.suppressed - dt);
    d.order = null; d.danger = null; d.sprint = false;
    c.t += dt;
    if (c.t > 8 && !c.there) c.spot = s.position.clone(); // non ci arriva: si cura dov'è
    if (!c.there && s.position.distanceTo(c.spot) > 1) {
        d.kneel = d.inCover = false;
        if (!d.path && d.repathCd <= 0) { d.repathCd = 1; d.path = game.nav.findPath(s.position, c.spot); }
        return true;
    }
    c.there = true;
    d.path = null; d.inCover = true; d.kneel = true; d.healing = true;
    d.health = Math.min(100, d.health + dt * 4);
    if (d.health >= 75) { d.cura = null; d.inCover = d.kneel = d.healing = false; }
    return true;
}
