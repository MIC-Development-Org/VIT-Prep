import assert from 'node:assert/strict';
import test from 'node:test';
import {
  getEffectiveRoles,
  resolveRoleForEmail,
  SUPER_ADMIN_EMAIL,
} from '../src/lib/role-assignment';

test('pranav.elangovel2025@vitstudent.ac.in receives admin (moderator + admin) roles', () => {
  const role = resolveRoleForEmail(SUPER_ADMIN_EMAIL);
  assert.equal(role, 'admin');
  assert.equal(resolveRoleForEmail('  PRANAV.ELANGOVEL2025@VITSTUDENT.AC.IN '), 'admin');
  assert.deepEqual(getEffectiveRoles(role), ['moderator', 'admin']);
});

test('all other institutional accounts receive student role', () => {
  assert.equal(resolveRoleForEmail('student.2025@vitstudent.ac.in'), 'student');
  assert.equal(resolveRoleForEmail('faculty@vit.ac.in'), 'student');
  assert.equal(resolveRoleForEmail(null), 'student');
  assert.deepEqual(getEffectiveRoles('student'), ['student']);
});
