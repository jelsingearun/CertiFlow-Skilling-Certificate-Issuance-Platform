// auth.test.ts
import { test } from 'node:test';
import assert from 'assert';
import request from 'supertest';

// Updated login payload fields
async function getToken(role: string) {
  const app = buildTestApp();
  const res = await request(app)
    .post('/api/auth/login')
    .send({ email: `${role.toLowerCase()}@example.com`, password: 'password' });
  assert.equal(res.status, 200);
  return res.body.token;
}

import { buildTestApp } from '../src/server/start-server';

// Helper to obtain JWT token for a test user
async function getToken(role: string) {
  const app = buildTestApp();
  const res = await request(app)
    .post('/api/auth/login')
    .send({ username: `${role.toLowerCase()}@example.com`, password: 'password' });
  assert.equal(res.status, 200);
  return res.body.token;
}

test('Login with valid credentials should succeed', async (t) => {
  const token = await getToken('TRAINING_CENTRE');
  assert.ok(token, 'Token should be returned');
});

test('Access protected route without token should be denied', async (t) => {
  const app = buildTestApp();
  const res = await request(app).get('/api/protected');
  assert.equal(res.status, 401);
});

test('Access protected route with valid token should succeed', async (t) => {
  const token = await getToken('TRAINING_CENTRE');
  const app = buildTestApp();
  const res = await request(app)
    .get('/api/protected')
    .set('Authorization', `Bearer ${token}`);
  assert.equal(res.status, 200);
});
