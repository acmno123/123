import assert from 'node:assert/strict';
import fs from 'node:fs';
import { describe, it } from 'node:test';

/**
 * Static & structural verification of the Dirty Dozen security invariants in firestore.rules.
 */
describe('Firestore Security Rules — Dirty Dozen Invariants', () => {
  const rules = fs.readFileSync(
    fs.existsSync('firestore.rules') ? 'firestore.rules' : 'DRAFT_firestore.rules',
    'utf8'
  );

  it('enforces global default-deny catch-all and rules_version = 2', () => {
    assert.match(rules, /rules_version\s*=\s*'2'/);
    assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
  });

  it('requires verified auth, path ID validation, and owner UID matching', () => {
    assert.match(rules, /request\.auth\.token\.email_verified\s*==\s*true/);
    assert.match(rules, /isValidId\(/);
    assert.match(rules, /isValidSlotId\(/);
    assert.match(rules, /existing\(\)\.ownerId\s*==\s*request\.auth\.uid/);
  });

  it('prevents shadow updates, timestamp forgery, and immutable field tampering', () => {
    assert.match(rules, /affectedKeys\(\)\.hasOnly\(/);
    assert.match(rules, /incoming\(\)\.createdAt\s*==\s*request\.time/);
    assert.match(rules, /incoming\(\)\.updatedAt\s*==\s*request\.time/);
    assert.match(rules, /incoming\(\)\.createdAt\s*==\s*existing\(\)\.createdAt/);
    assert.match(rules, /incoming\(\)\.ownerId\s*==\s*existing\(\)\.ownerId/);
  });

  it('bounds all string sizes and array lengths inside saveData', () => {
    assert.match(rules, /data\.slotLabel\.size\(\)\s*<=\s*40/);
    assert.match(rules, /data\.district\.size\(\)\s*<=\s*64/);
    assert.match(rules, /m\.collectedPackages\.size\(\)\s*<=\s*30/);
    assert.match(rules, /m\.collectedSalvages\.size\(\)\s*<=\s*20/);
    assert.match(rules, /m\.clearedSpeedTraps\.size\(\)\s*<=\s*20/);
    assert.match(rules, /m\.vehicles\.size\(\)\s*<=\s*12/);
  });
});
