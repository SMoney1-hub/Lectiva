/**
 * Structural Firestore Security Rules Verification Spec
 * Verifies the Dirty Dozen security invariants against firestore.rules.
 * Run live emulator tests with @firebase/rules-unit-testing when Firebase Emulator is installed.
 */
import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import test from 'node:test';

const rulesPath = path.resolve(process.cwd(), 'firestore.rules');
const rules = fs.readFileSync(rulesPath, 'utf8');

test('rules use version 2 and start with default deny catch-all', () => {
  assert.match(rules, /rules_version\s*=\s*'2';/);
  assert.match(rules, /match \/\{document=\*\*\}\s*\{\s*allow read, write: if false;\s*\}/);
});

test('all blueprint collections are covered by match blocks', () => {
  const blueprint = JSON.parse(fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf8'));
  for (const collectionPath of Object.keys(blueprint.firestore)) {
    const rootSegment = collectionPath.split('/')[1];
    assert.ok(rules.includes(`match /${rootSegment}/`), `Missing rules for collection: ${rootSegment}`);
  }
});

test('super_admin requires verified email or admins doc', () => {
  assert.match(rules, /isEmailVerified\(\)/);
  assert.match(rules, /request\.auth\.token\.email_verified == true/);
  assert.match(rules, /exists\(\/databases\/\$\(database\)\/documents\/admins\/\$\(request\.auth\.uid\)\)/);
});

test('audit logs are strictly immutable (no update or delete)', () => {
  const block = rules.slice(rules.indexOf('match /auditLogs/{logId}'));
  assert.match(block, /allow update, delete: if false;/);
});

test('user PII subcollection restricts read to owner or super admin', () => {
  const block = rules.slice(rules.indexOf('match /private/{docId}'));
  assert.match(block, /allow get: if isValidId\(userId\) && isValidId\(docId\) && \(isOwner\(userId\) \|\| isSuperAdmin\(\)\);/);
  assert.match(block, /allow list: if false;/);
});

test('submissions block student self-grading on create and update', () => {
  const block = rules.slice(rules.indexOf('match /submissions/{submissionId}'));
  assert.match(block, /!\('marksAwarded' in incoming\(\)\)/);
  assert.match(block, /existing\(\)\.status != 'returned'/);
});
