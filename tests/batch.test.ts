// batch.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import { buildTestApp } from '../src/server/start-server';
import { createDatabaseHandle, runMigrations } from '../src/db/client';

async function getAuthToken() {
  const app = await buildTestApp();
  const res = await supertest(app)
    .post('/api/auth/login')
    .send({ username: 'training_centre@example.com', password: 'password' });
  assert.equal(res.status, 200);
  return res.body.token;
}

test('Create draft batch', async (t) => {
  const token = await getAuthToken();
  const app = await buildTestApp();
  const request = supertest(app);
  const res = await request
    .post('/api/batches/draft')
    .set('Authorization', `Bearer ${token}`)
    .send({
      batchName: 'Test Batch',
      courseName: 'Test Course',
      courseCode: 'TC101',
      cohortEndDate: '2024-12-31',
    })
    .expect(201);
  assert.ok(res.body.batch);
  assert.equal(res.body.batch.batchName, 'Test Batch');
});
