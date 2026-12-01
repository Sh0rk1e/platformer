import { Input } from './input.js';
import { formatTime, gradeRun, overlaps } from './utils.js';
import { Player } from '../entities/player.js';
import { Effects } from '../entities/effects.js';
import { spawnEnemies, updateEnemies, updateProjectiles } from '../entities/enemy.js';
import { normalizeLevel, enemyRect, collisionPlatforms, updateMovingPlatforms, updateFragilePlatforms } from '../systems/level.js';
import { SaveStore } from '../systems/storage.js';
import { AudioManager } from '../systems/audio.js';
import { Renderer } from '../render/renderer.js';
import { STORY } from '../systems/story.js';

const FIXED_STEP = 1000 / 60;

export class Game {
  constructor({ canvas, hud }) {
    this.input = new Input();
    this.save = new SaveStore();
    this.audio = new AudioManager(this.save.data.settings);
    this.renderer = new Renderer(canvas, this.save.data.settings);

    this.hud = hud;
    this.state = 'menu';
    this.manifest = null;
    this.campaign = [];
    this.level = null;
    this.levelIndex = 0;

    this.player = null;
    this.effects = new Effects();
    this.enemies = [];
    this.projectiles = [];

    this.levelStartMs = 0;
    this.deaths = 0;
    this.runCollectibles = 0;
    this.summary = null;
    this.pausedAtMs = 0;
    this.pausedTotalMs = 0;
    this.toastUntil = 0;
    this.storySeen = new Set();
    this.cinematicKey = null;
    this.cinematicSlide = 0;
    this.cinematicTimer = null;
    this.cinematicDone = null;

    this.accumulator = 0;
    this.lastTs = performance.now();
  }

  async start() {
    try {
      await this.loadManifest();
    } catch (error) {
      this.hud.levelList.textContent = 'Unable to load levels. Run this folder through a local web server.';
      console.error(error);
      requestAnimationFrame((ts) => this.frame(ts));
      return;
    }
    this.bootstrapUnlocks();
    this.buildMenu();
    this.bindUI();
    this.audio.startMusic();
    requestAnimationFrame((ts) => this.frame(ts));
  }

  async loadManifest() {
    const res = await fetch('./levels/builtin/manifest.json');
    this.manifest = await res.json();
    this.campaign = [...(this.manifest.builtin || [])];
  }

  bootstrapUnlocks() {
    this.campaign.forEach((id, idx) => this.save.ensureLevel(id, idx === 0));
    if (this.manifest.bonus?.length) this.save.ensureLevel(this.manifest.bonus[0], false);
    this.save.persist();
  }

  bindUI() {
    this.hud.pauseBtn.onclick = () => {
      if (!this.level) return;
      this.setState(this.state === 'paused' ? 'playing' : 'paused');
      this.renderOverlay();
    };

    this.hud.resumeBtn.onclick = () => {
      if (!this.level) return;
      this.setState('playing');
      this.renderOverlay();
    };

    this.hud.restartBtn.onclick = () => this.resetCurrentLevel();
    this.hud.menuBtn.onclick = () => this.goToMenu();
    this.hud.resetSaveBtn.onclick = () => {
      if (!confirm('Reset all progress and settings?')) return;
      localStorage.removeItem('neon-pulse-save-v2');
      window.location.reload();
    };
    this.hud.nextBtn.onclick = () => this.advanceAfterCompletion();
    this.hud.overlayMenuBtn.onclick = () => this.goToMenu();
    this.hud.cinematicNext.onclick = () => this.advanceCinematic();
    this.hud.cinematicSkip.onclick = () => this.finishCinematic();

    this.hud.musicVol.oninput = () => this.updateSettings({ musicVol: Number(this.hud.musicVol.value) });
    this.hud.sfxVol.oninput = () => this.updateSettings({ sfxVol: Number(this.hud.sfxVol.value) });
    this.hud.muteToggle.onchange = () => this.updateSettings({ mute: !!this.hud.muteToggle.checked });
    this.hud.reduceShake.onchange = () => this.updateSettings({ reducedShake: !!this.hud.reduceShake.checked });
    this.hud.highContrast.onchange = () => this.updateSettings({ highContrastHazards: !!this.hud.highContrast.checked });

    this.applySettingsToUI();
  }

  updateSettings(patch) {
    this.save.setSettings(patch);
    this.audio.applySettings(this.save.data.settings);
    this.renderer.applySettings(this.save.data.settings);
    this.applySettingsToUI();
  }

  applySettingsToUI() {
    const s = this.save.data.settings;
    this.hud.musicVol.value = String(s.musicVol);
    this.hud.sfxVol.value = String(s.sfxVol);
    this.hud.muteToggle.checked = s.mute;
    this.hud.reduceShake.checked = s.reducedShake;
    this.hud.highContrast.checked = s.highContrastHazards;
  }

  buildMenu() {
    this.hud.levelList.innerHTML = '';

    const makeBtn = (label, id, isLocked, idx, isBonus = false) => {
      const btn = document.createElement('button');
      btn.className = 'lvl-btn';
      btn.textContent = isLocked ? `${label} (LOCKED)` : label;
      btn.disabled = isLocked;
      btn.onclick = () => {
        this.levelIndex = idx;
        this.loadLevelById(id, { isBonus });
      };
      this.hud.levelList.appendChild(btn);
    };

    this.campaign.forEach((f, i) => {
      const state = this.save.ensureLevel(f, i === 0);
      const bestTime = state.bestTime == null ? '' : ` · ${formatTime(state.bestTime)}`;
      const stats = state.completed ? ` · ${state.bestGrade || 'D'} · ${state.maxCollectibles} shards${bestTime}` : '';
      makeBtn(`LEVEL ${i + 1}: ${f.replace('.json', '')}${stats}`, f, !state.unlocked, i, false);
    });

    const bonusId = this.manifest.bonus?.[0];
    if (bonusId) {
      const unlocked = this.isBonusUnlocked();
      makeBtn(`BONUS: ${bonusId.replace('.json', '')}`, bonusId, !unlocked, this.campaign.length, true);
    }
  }

  isBonusUnlocked() {
    const threshold = this.manifest.bonusUnlockCollectibles || 10;
    return this.save.data.totalCollectibles >= threshold;
  }

  async loadLevelById(id, { isBonus = false } = {}) {
    try {
      const res = await fetch(`./levels/builtin/${id}`);
      if (!res.ok) throw new Error(`Could not load ${id} (${res.status})`);
      const raw = await res.json();
      this.level = normalizeLevel(raw, id);
    } catch (error) {
      this.showToast(`Could not load ${id}`);
      console.error(error);
      return;
    }
    this.level.isBonus = isBonus;

    for (const cp of this.level.checkpoints) cp.active = false;
    for (const c of this.level.collectibles) c.collected = false;

    this.player = new Player(this.level.spawnPoint);
    this.enemies = spawnEnemies(this.level.enemies);
    this.projectiles = [];
    this.effects = new Effects();

    this.levelStartMs = 0;
    this.deaths = 0;
    this.runCollectibles = 0;
    this.summary = null;

    this.pausedAtMs = 0;
    this.pausedTotalMs = 0;
    const levelKey = id.replace('.json', '');
    const storyKey = !this.storySeen.has('intro') && levelKey === 'level1' ? 'intro' : levelKey;
    if (STORY[storyKey] && !this.storySeen.has(storyKey)) {
      this.storySeen.add(storyKey);
      this.playCinematic(storyKey, () => this.beginLevel());
    } else {
      this.beginLevel();
    }
    this.hud.levelName.textContent = this.level.levelName;
    this.hud.menu.classList.add('hidden');
  }

  beginLevel() {
    this.levelStartMs = performance.now();
    this.setState('playing');
    this.hud.cinematic.classList.add('hidden');
    this.showToast(`Entering ${this.level.levelName}`);
  }

  playCinematic(key, done) {
    const sequence = STORY[key];
    if (!sequence) return done?.();
    if (this.cinematicTimer) window.clearTimeout(this.cinematicTimer);
    this.cinematicKey = key;
    this.cinematicSlide = 0;
    this.cinematicDone = done;
    this.setState('cinematic');
    this.hud.overlay.classList.add('hidden');
    this.hud.cinematic.classList.remove('hidden');
    this.renderCinematic();
    this.cinematicTimer = window.setTimeout(() => this.advanceCinematic(), sequence.slideDuration || 9000);
  }

  renderCinematic() {
    const sequence = STORY[this.cinematicKey];
    const slide = sequence.slides[this.cinematicSlide];
    this.hud.cinematic.style.setProperty('--cinematic-accent', sequence.accent);
    this.hud.cinematicKicker.textContent = slide.kicker;
    this.hud.cinematicTitle.textContent = slide.title;
    this.hud.cinematicText.textContent = slide.text;
    this.hud.cinematicArt.dataset.art = slide.art;
    this.hud.cinematicProgress.style.setProperty('--progress', `${((this.cinematicSlide + 1) / sequence.slides.length) * 100}%`);
    this.hud.cinematicNext.textContent = this.cinematicSlide === sequence.slides.length - 1 ? 'Enter the run' : 'Continue';
  }

  advanceCinematic() {
    if (this.state !== 'cinematic') return;
    const sequence = STORY[this.cinematicKey];
    if (this.cinematicSlide < sequence.slides.length - 1) {
      this.cinematicSlide += 1;
      this.renderCinematic();
      if (this.cinematicTimer) window.clearTimeout(this.cinematicTimer);
      this.cinematicTimer = window.setTimeout(() => this.advanceCinematic(), sequence.slideDuration || 9000);
    } else {
      this.finishCinematic();
    }
  }

  finishCinematic() {
    if (this.cinematicTimer) window.clearTimeout(this.cinematicTimer);
    this.cinematicTimer = null;
    this.hud.cinematic.classList.add('hidden');
    const done = this.cinematicDone;
    this.cinematicDone = null;
    done?.();
  }

  resetCurrentLevel() {
    const id = this.level?.meta?.id;
    if (!id) return;
    this.loadLevelById(id, { isBonus: !!this.level.isBonus });
  }

  goToMenu() {
    this.setState('menu');
    this.level = null;
    this.player = null;
    this.enemies = [];
    this.projectiles = [];
    this.hud.menu.classList.remove('hidden');
    this.hud.overlay.classList.add('hidden');
    this.hud.levelName.textContent = 'Menu';
    this.hud.timer.textContent = '00:00';
    this.hud.deaths.textContent = '0';
    this.hud.health.textContent = '5/5';
    this.hud.shards.textContent = '0/0';
    this.hud.dash.textContent = '0/100';
    this.hud.toast.classList.add('hidden');
  }

  setState(next) {
    if (this.state === next) return;
    if (next === 'paused') this.pausedAtMs = performance.now();
    if (this.state === 'paused' && next !== 'paused' && this.pausedAtMs) {
      this.pausedTotalMs += performance.now() - this.pausedAtMs;
      this.pausedAtMs = 0;
    }
    this.state = next;
  }

  activeElapsedSec() {
    const paused = this.pausedTotalMs + (this.state === 'paused' && this.pausedAtMs
      ? performance.now() - this.pausedAtMs : 0);
    return Math.max(0, (performance.now() - this.levelStartMs - paused) / 1000);
  }

  showToast(message, duration = 2200) {
    this.hud.toast.textContent = message;
    this.hud.toast.classList.remove('hidden');
    this.toastUntil = performance.now() + duration;
  }

  frame(ts) {
    let delta = ts - this.lastTs;
    this.lastTs = ts;
    delta = Math.min(delta, 50);
    this.accumulator += delta;

    while (this.accumulator >= FIXED_STEP) {
      this.update(FIXED_STEP / (1000 / 60));
      this.accumulator -= FIXED_STEP;
      this.input.clearFrame();
    }

    this.render();
    requestAnimationFrame((t) => this.frame(t));
  }

  update(dt) {
    this.controlTransitions();

    if (this.input.tap('Escape')) {
      if (this.state === 'playing') this.setState('paused');
      else if (this.state === 'paused') this.setState('playing');
      this.renderOverlay();
    }

    if (this.input.tap('F3')) {
      this.showToast(`Debug mode ${this.renderer.toggleDebug() ? 'on' : 'off'}`);
    }

    if (this.state === 'cinematic') {
      if (this.input.tap('Enter') || this.input.tap('Space')) this.advanceCinematic();
      return;
    }

    if (this.state !== 'playing' || !this.level || !this.player) return;

    if (this.input.tap('KeyR')) this.resetCurrentLevel();

    updateMovingPlatforms(this.level, dt);
    this.player.update(this.input, this.level, dt);
    this.handleWorldInteractions();

    updateFragilePlatforms(this.level, this.player, dt);
    const platforms = collisionPlatforms(this.level);
    updateEnemies(this.enemies, platforms, this.player, dt, this.projectiles);
    updateProjectiles(this.projectiles, dt, platforms);

    this.renderer.updateCamera(this.player, dt, this.save.data.settings.reducedShake);
    this.effects.update(dt);
  }

  handleWorldInteractions() {
    const p = this.player.rect();

    for (const h of this.level.hazards) {
      if (overlaps(p, h)) this.applyDamage(h.x);
    }

    for (const projectile of this.projectiles) {
      if (overlaps(p, projectile)) {
        projectile.alive = false;
        this.applyDamage(projectile.x);
      }
    }

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const er = enemyRect(e);
      if (!overlaps(p, er)) continue;

      const stomped = this.player.vel.y > 2 && p.y + p.h - 8 < e.y + 8;
      const dashKill = this.player.isDashing;

      if (stomped || dashKill) {
        e.alive = false;
        this.player.vel.y = -8;
        this.effects.burst(er, '#ffdd88', 10);
        this.audio.sfx(800, 0.06, 'triangle', 1.1);
        this.renderer.pulseShake(this.save.data.settings.reducedShake ? 2 : 6);
      } else {
        this.applyDamage(e.x);
      }
    }

    for (const cp of this.level.checkpoints) {
      if (overlaps(p, cp)) {
        this.player.lastSafeCheckpoint = { x: cp.x, y: cp.y - this.player.h - 2 };
        if (!cp.active) {
          cp.active = true;
          this.effects.burst(cp, '#00ff88', 8);
          this.audio.sfx(620, 0.1, 'sine', 0.8);
        }
      }
    }

    for (const c of this.level.collectibles) {
      if (c.collected) continue;
      if (overlaps(p, c)) {
        c.collected = true;
        this.runCollectibles += 1;
        this.effects.burst(c, '#00ff88', 7);
        this.audio.sfx(950, 0.05, 'square', 0.9);
      }
    }

    for (const t of this.level.triggers) {
      if (t.used) continue;
      if (overlaps(p, t)) {
        t.used = true;
        if (t.type === 'message') this.showToast(t.text || 'Triggered');
      }
    }

    for (const s of this.level.switches) {
      if (s.active || !overlaps(p, s)) continue;
      s.active = true;
      const door = this.level.doors.find((d) => d.id === s.targetDoor);
      if (door) door.open = true;
      this.effects.burst(s, '#00ff88', 10);
      this.showToast(s.text || 'Access granted');
    }

    for (const pad of this.level.bouncePads) {
      if (overlaps(p, pad) && this.player.vel.y >= 0 && p.y + p.h <= pad.y + 16) {
        this.player.vel.y = pad.force || -17;
        this.effects.burst(pad, '#00f2ff', 8);
      }
    }

    for (const zone of this.level.boostZones) {
      if (overlaps(p, zone)) this.player.vel.x = (zone.direction || 1) * (zone.speed || 14);
    }

    for (const teleporter of this.level.teleporters) {
      if (this.player.teleportCooldown > 0 || !overlaps(p, teleporter)) continue;
      const target = this.level.teleporters.find((t) => t.id === teleporter.target);
      if (!target) continue;
      this.player.pos.x = target.x;
      this.player.pos.y = target.y - this.player.h - 4;
      this.player.teleportCooldown = 30;
      this.showToast('Warp complete');
      this.effects.burst(target, '#8b5cf6', 12);
    }

    for (const g of this.level.goals) {
      if (overlaps(p, g)) {
        this.finishLevel();
        return;
      }
    }

    if (this.player.health <= 0) {
      this.deaths += 1;
      this.effects.flash = 0.35;
      this.effects.burst(this.player.rect(), '#ff0077', 16);
      this.player.respawnAtCheckpoint();
      this.audio.sfx(180, 0.16, 'sawtooth', 1.2);
      this.renderer.pulseShake(this.save.data.settings.reducedShake ? 2 : 8);
    }

    // Soft fail-safe if player falls out of level bounds.
    if (this.player.pos.y > 2000) {
      this.player.health = 0;
    }
  }

  applyDamage(sourceX) {
    if (!this.player.damage(sourceX)) return;
    this.effects.flash = 0.3;
    this.audio.sfx(220, 0.06, 'sawtooth', 1);
    this.renderer.pulseShake(this.save.data.settings.reducedShake ? 1.5 : 5);
  }

  finishLevel() {
    if (this.state !== 'playing') return;

    const id = this.level.meta.id;
    const timeSec = this.activeElapsedSec();
    const totalCollectibles = this.level.collectibles.length;
    const grade = gradeRun({
      timeSec,
      deaths: this.deaths,
      collected: this.runCollectibles,
      totalCollectibles,
      parTime: this.level.meta.parTime
    });

    this.save.updateLevelResult(id, {
      timeSec,
      deaths: this.deaths,
      collected: this.runCollectibles,
      grade
    });

    this.save.addCollectibles(id, this.level.collectibles);

    const campaignIdx = this.campaign.indexOf(id);
    if (campaignIdx >= 0 && campaignIdx < this.campaign.length - 1) {
      this.save.unlockLevel(this.campaign[campaignIdx + 1]);
    }

    if (this.isBonusUnlocked() && this.manifest.bonus?.length) {
      this.save.unlockLevel(this.manifest.bonus[0]);
    }

    this.summary = { id, timeSec, deaths: this.deaths, collected: this.runCollectibles, totalCollectibles, grade };

    if (!this.level.isBonus && campaignIdx === this.campaign.length - 1) {
      this.playCinematic('ending', () => {
        this.setState('gameOver');
        this.renderCampaignSummary();
      });
    } else {
      this.setState('levelComplete');
      this.renderOverlay(`${this.level.levelName} COMPLETE | Grade ${grade}`);
    }

    this.audio.sfx(740, 0.2, 'triangle', 1.3);
    this.buildMenu();
  }

  renderCampaignSummary() {
    const completed = this.campaign
      .map((id) => ({ id, state: this.save.ensureLevel(id, false) }))
      .filter((x) => x.state.completed);

    const avgDeaths = completed.length
      ? (completed.reduce((sum, x) => sum + (x.state.minDeaths ?? 0), 0) / completed.length).toFixed(1)
      : '0.0';

    this.setOverlayContent('Campaign Complete', [
      `Levels cleared: ${completed.length}/${this.campaign.length}`,
      `Total shards: ${this.save.data.totalCollectibles}`,
      `Average best deaths: ${avgDeaths}`,
      'Press Enter to return to menu'
    ]);
    this.hud.overlay.classList.remove('hidden');
  }

  setOverlayContent(title, lines = []) {
    this.hud.overlayText.replaceChildren();
    const heading = document.createElement('h2');
    heading.textContent = title;
    this.hud.overlayText.appendChild(heading);
    for (const line of lines) {
      const paragraph = document.createElement('p');
      paragraph.textContent = line;
      this.hud.overlayText.appendChild(paragraph);
    }
  }

  renderOverlay(message) {
    if (this.state === 'playing') {
      this.hud.overlay.classList.add('hidden');
      return;
    }

    if (this.state === 'paused') {
      this.setOverlayContent('Paused', ['Esc to continue']);
      this.hud.overlayActions.classList.add('hidden');
    } else if (this.state === 'levelComplete') {
      this.setOverlayContent('Level Complete', [
        this.summary ? `Grade ${this.summary.grade}` : '',
        'Press Enter for next level or M for menu'
      ]);
      this.hud.overlayActions.classList.remove('hidden');
      this.hud.nextBtn.classList.remove('hidden');
    } else if (this.state === 'gameOver') {
      this.hud.overlayActions.classList.remove('hidden');
      this.hud.nextBtn.classList.add('hidden');
      return;
    } else if (message) {
      this.setOverlayContent(message);
    }

    this.hud.overlay.classList.remove('hidden');
  }

  controlTransitions() {
    if (this.state === 'playing' && this.input.tap('KeyM')) {
      this.goToMenu();
      return;
    }

    if (this.state === 'levelComplete' && this.input.tap('Enter')) {
      this.advanceAfterCompletion();
    }

    if ((this.state === 'levelComplete' || this.state === 'gameOver') && this.input.tap('KeyM')) {
      this.goToMenu();
    }

    if (this.state === 'gameOver' && this.input.tap('Enter')) {
      this.goToMenu();
    }
  }

  advanceAfterCompletion() {
    if (this.state !== 'levelComplete') return;
    const current = this.campaign.indexOf(this.level.meta.id);
    if (current >= 0 && current < this.campaign.length - 1) {
      this.levelIndex = current + 1;
      this.loadLevelById(this.campaign[this.levelIndex]);
    } else {
      this.goToMenu();
    }
  }

  render() {
    if (this.toastUntil && performance.now() >= this.toastUntil) {
      this.hud.toast.classList.add('hidden');
      this.toastUntil = 0;
    }
    if (this.state === 'menu' && !this.level) {
      this.renderer.beginFrame();
      this.renderer.endFrame();
      return;
    }

    if (this.level && this.player) {
      this.renderer.beginFrame();
      this.renderer.drawWorld(this.level, this.player, this.enemies, this.projectiles, this.effects, this.save.data.settings);
      this.renderer.endFrame();

      const elapsedSec = this.levelStartMs ? this.activeElapsedSec() : 0;
      this.hud.timer.textContent = formatTime(elapsedSec);
      this.hud.deaths.textContent = String(this.deaths);
      this.hud.health.textContent = `${this.player.health}/${this.player.healthMax}`;
      this.hud.shards.textContent = `${this.runCollectibles}/${this.level.collectibles.length}`;
      this.hud.dash.textContent = `${Math.round(this.player.dashEnergy)}/${this.player.dashMax}`;
    }
  }
}
