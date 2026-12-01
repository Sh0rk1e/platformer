const DEFAULT_META = {
  id: 'unknown',
  title: 'Untitled',
  parTime: 60,
  collectibleTarget: 0
};

export const normalizeLevel = (raw, id) => {
  if (!raw || typeof raw !== 'object') throw new Error(`Level ${id} is not an object`);
  const rects = (name) => {
    const source = raw[name] ?? [];
    if (!Array.isArray(source)) throw new Error(`${name} must be an array in ${id}`);
    return source.map((r, index) => {
    if (!r || ![r.x, r.y, r.w, r.h].every(Number.isFinite) || r.w <= 0 || r.h <= 0) {
      throw new Error(`Invalid ${name}[${index}] in ${id}`);
    }
    return { ...r };
    });
  };
  const spawnPoint = raw.spawnPoint || { x: 64, y: 64 };
  if (!spawnPoint || !Number.isFinite(spawnPoint.x) || !Number.isFinite(spawnPoint.y)) {
    throw new Error(`Invalid spawnPoint in ${id}`);
  }
  const meta = {
    ...DEFAULT_META,
    id,
    title: raw.levelName || raw.meta?.title || id,
    parTime: raw.parTime || raw.meta?.parTime || DEFAULT_META.parTime,
    collectibleTarget: raw.meta?.collectibleTarget || (raw.collectibles ? raw.collectibles.length : 0)
  };

  if (!Number.isFinite(meta.parTime) || meta.parTime <= 0) throw new Error(`Invalid parTime in ${id}`);

  const level = {
    levelName: raw.levelName || meta.title,
    meta,
    spawnPoint: { x: spawnPoint.x, y: spawnPoint.y },
    platforms: rects('platforms'),
    movingPlatforms: rects('movingPlatforms').map((p) => ({
      ...p,
      startX: p.x,
      startY: p.y,
      time: p.phase || 0,
      axis: p.axis || 'x',
      distance: p.distance || 100,
      speed: p.speed || 0.02
    })),
    doors: rects('doors').map((d) => ({ ...d, open: !!d.open })),
    switches: rects('switches').map((s) => ({ ...s, active: false })),
    bouncePads: rects('bouncePads'),
    boostZones: rects('boostZones'),
    gravityZones: rects('gravityZones'),
    teleporters: rects('teleporters').map((t) => ({ ...t, used: false })),
    fragilePlatforms: rects('fragilePlatforms').map((p) => ({ ...p, broken: false, timer: 0 })),
    hazards: rects('hazards'),
    goals: rects('goals'),
    checkpoints: rects('checkpoints'),
    collectibles: rects('collectibles').map((c, index) => ({ ...c, id: c.id || String(index) })),
    enemies: rects('enemies'),
    triggers: rects('triggers')
  };

  const requireUniqueIds = (items, name) => {
    const ids = items.map((item) => item.id).filter(Boolean);
    if (new Set(ids).size !== ids.length) throw new Error(`Duplicate ${name} id in ${id}`);
  };
  requireUniqueIds(level.doors, 'door');
  requireUniqueIds(level.switches, 'switch');
  requireUniqueIds(level.teleporters, 'teleporter');
  requireUniqueIds(level.fragilePlatforms, 'fragile platform');

  const doorIds = new Set(level.doors.map((door) => door.id).filter(Boolean));
  for (const platform of level.platforms) {
    if (platform.doorId && !doorIds.has(platform.doorId)) throw new Error(`Unknown door ${platform.doorId} in ${id}`);
    if (platform.fragileId && !level.fragilePlatforms.some((item) => item.id === platform.fragileId)) {
      throw new Error(`Unknown fragile platform ${platform.fragileId} in ${id}`);
    }
  }
  for (const switchItem of level.switches) {
    if (switchItem.targetDoor && !doorIds.has(switchItem.targetDoor)) {
      throw new Error(`Unknown switch door ${switchItem.targetDoor} in ${id}`);
    }
  }
  const teleporterIds = new Set(level.teleporters.map((teleporter) => teleporter.id).filter(Boolean));
  for (const teleporter of level.teleporters) {
    if (!teleporter.id || !teleporter.target || !teleporterIds.has(teleporter.target)) {
      throw new Error(`Invalid teleporter target in ${id}`);
    }
  }
  const enemyTypes = new Set(['patroller', 'jumper', 'shooter']);
  for (const enemy of level.enemies) {
    if (!enemyTypes.has(enemy.type || 'patroller')) throw new Error(`Unsupported enemy type in ${id}`);
  }
  return level;
};

export const collisionPlatforms = (level) => [
  ...level.platforms.filter((p) => {
    if (p.fragileId && level.fragilePlatforms.find((f) => f.id === p.fragileId)?.broken) return false;
    const door = p.doorId && level.doors.find((d) => d.id === p.doorId);
    return !door || !door.open;
  }),
  ...(level.fragilePlatforms || []).filter((p) => !p.broken),
  ...(level.doors || []).filter((door) => !door.open && !level.platforms.some((p) => p.doorId === door.id)),
  ...(level.movingPlatforms || [])
];

export const updateMovingPlatforms = (level, dt) => {
  for (const p of level.movingPlatforms || []) {
    p.time += p.speed * dt;
    const offset = Math.sin(p.time) * p.distance;
    p.x = p.startX + (p.axis === 'x' ? offset : 0);
    p.y = p.startY + (p.axis === 'y' ? offset : 0);
  }
};

export const updateFragilePlatforms = (level, player, dt) => {
  for (const platform of level.fragilePlatforms || []) {
    if (platform.broken) continue;
    const touching = player.pos.x < platform.x + platform.w && player.pos.x + player.w > platform.x
      && player.pos.y + player.h >= platform.y && player.pos.y + player.h <= platform.y + 12;
    if (touching) platform.timer += dt;
    if (platform.timer >= (platform.breakDelay || 45)) platform.broken = true;
  }
};

export const enemyRect = (enemy) => ({ x: enemy.x, y: enemy.y, w: enemy.w, h: enemy.h });
