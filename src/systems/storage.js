const SAVE_KEY = 'neon-pulse-save-v2';

const defaultData = () => ({
  levels: {},
  settings: {
    musicVol: 0.35,
    sfxVol: 0.55,
    mute: false,
    reducedShake: false,
    highContrastHazards: false
  },
    totalCollectibles: 0,
    collectedCollectibles: {}
});

export class SaveStore {
  constructor() {
    this.data = defaultData();
    this.load();
  }

  load() {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      this.data = {
        ...defaultData(),
        ...parsed,
        settings: { ...defaultData().settings, ...(parsed.settings || {}) },
        levels: parsed.levels || {},
        collectedCollectibles: parsed.collectedCollectibles || {}
      };
      if (!parsed.collectedCollectibles && Number(parsed.totalCollectibles) > 0) {
        for (let i = 0; i < Number(parsed.totalCollectibles); i++) {
          this.data.collectedCollectibles[`legacy:${i}`] = true;
        }
      }
      this.data.totalCollectibles = Object.keys(this.data.collectedCollectibles).length;
    } catch {
      this.data = defaultData();
    }
  }

  persist() {
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.data));
    } catch {
      // Private browsing or quota restrictions should not crash gameplay.
    }
  }

  ensureLevel(id, unlocked = false) {
    if (!this.data.levels[id]) {
      this.data.levels[id] = {
        unlocked,
        completed: false,
        bestTime: null,
        minDeaths: null,
        maxCollectibles: 0,
        bestGrade: null
      };
    }
    return this.data.levels[id];
  }

  updateLevelResult(id, result) {
    const level = this.ensureLevel(id, false);
    level.completed = true;
    level.bestTime = level.bestTime == null ? result.timeSec : Math.min(level.bestTime, result.timeSec);
    level.minDeaths = level.minDeaths == null ? result.deaths : Math.min(level.minDeaths, result.deaths);
    level.maxCollectibles = Math.max(level.maxCollectibles, result.collected);
    const rank = ['D', 'C', 'B', 'A', 'S'];
    if (!level.bestGrade || rank.indexOf(result.grade) > rank.indexOf(level.bestGrade)) level.bestGrade = result.grade;
    this.persist();
  }

  unlockLevel(id) {
    this.ensureLevel(id, true).unlocked = true;
    this.persist();
  }

  setSettings(next) {
    this.data.settings = { ...this.data.settings, ...next };
    this.persist();
  }

  addCollectibles(levelId, collectibles) {
    for (const collectible of collectibles) {
      if (collectible.collected && collectible.id) {
        this.data.collectedCollectibles[`${levelId}:${collectible.id}`] = true;
      }
    }
    this.data.totalCollectibles = Object.keys(this.data.collectedCollectibles).length;
    this.persist();
  }
}
