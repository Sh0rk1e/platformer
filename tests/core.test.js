import test from 'node:test';
import assert from 'node:assert/strict';
import { gradeRun, overlaps } from '../src/core/utils.js';
import { collisionPlatforms, normalizeLevel } from '../src/systems/level.js';

test('overlaps detects rectangle intersection', () => {
  assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 5, y: 5, w: 10, h: 10 }), true);
  assert.equal(overlaps({ x: 0, y: 0, w: 10, h: 10 }, { x: 10, y: 0, w: 10, h: 10 }), false);
});

test('gradeRun awards S for a clean, complete par run', () => {
  assert.equal(gradeRun({ timeSec: 20, deaths: 0, collected: 3, totalCollectibles: 3, parTime: 30 }), 'S');
});

test('level normalization assigns collectible IDs and validates mechanics', () => {
  const level = normalizeLevel({
    levelName: 'Test',
    platforms: [{ x: 0, y: 100, w: 100, h: 20 }],
    movingPlatforms: [{ x: 10, y: 50, w: 40, h: 10, axis: 'x' }],
    doors: [{ id: 'gate', x: 80, y: 50, w: 20, h: 50 }],
    switches: [{ id: 'switch', x: 20, y: 80, w: 10, h: 10, targetDoor: 'gate' }],
    collectibles: [{ x: 20, y: 20, w: 8, h: 8 }]
  }, 'test.json');
  assert.equal(level.collectibles[0].id, '0');
  assert.equal(collisionPlatforms(level).length, 2);
});
