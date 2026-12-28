import { test } from 'node:test';
import assert from 'node:assert/strict';
import { transition, type Application } from '../src/application.js';

const base: Application = { status: 'READY_FOR_APPROVAL', packageHash: 'a', evidence: [] };

test('approved application can be submitted', () => {
  assert.equal(transition(transition(base, 'APPROVED'), 'SUBMITTING').status, 'SUBMITTING');
});
test('changed documents invalidate approval', () => {
  const approved = transition(base, 'APPROVED');
  assert.throws(() => transition({ ...approved, packageHash: 'b' }, 'SUBMITTING'), /approved/);
});
test('no verified status without evidence', () => {
  assert.throws(() => transition({ ...base, status: 'SUBMITTING' }, 'SUBMITTED_VERIFIED'), /evidence/);
});
test('unconfirmed submission is never resubmitted', () => {
  assert.throws(() => transition({ ...base, status: 'SUBMISSION_UNCONFIRMED' }, 'SUBMITTING'), /Illegal/);
});
