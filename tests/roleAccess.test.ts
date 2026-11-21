// roleAccess.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import { buildTestApp } from '../src/server/start-server';

async function login(email: string) {
  const app = await buildTestApp();
  const res = await supertest(app)
    .post('/api/auth/login')
    .send({ email, password: 'password' });
  assert.equal(res.status, 200);
  return { token: res.body.token, app };
}

test('District officer cannot create draft batch (RBAC)', async (t) => {
  const { token, app } = await login('district_officer@example.com');
  const request = supertest(app);
  const res = await request
    .post('/api/batches/draft')
    .set('Authorization', `Bearer ${token}`)
    .send({
      batchName: 'ShouldFail',
      courseName: 'Test',
      courseCode: 'TC101',
      cohortEndDate: '2024-12-31',
    })
    .expect(403);
  assert.ok(res.body.error.includes('Forbidden'));
});

test('Authenticated user can fetch own profile via /api/auth/me', async (t) => {
  const { token, app } = await login('training_centre@example.com');
  const request = supertest(app);
  const res = await request
    .get('/api/auth/me')
    .set('Authorization', `Bearer ${token}`)
    .expect(200);
  assert.ok(res.body.user);
  assert.equal(res.body.user.email, 'training_centre@example.com');
});
