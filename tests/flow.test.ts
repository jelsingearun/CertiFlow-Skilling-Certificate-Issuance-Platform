// flow.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import { buildTestApp } from '../src/server/start-server';

async function loginAs(role: string) {
  const app = await buildTestApp();
  const res = await supertest(app)
    .post('/api/auth/login')
    .send({ email: `${role.toLowerCase()}@example.com`, password: 'password' });
  assert.equal(res.status, 200);
  assert.ok(res.body.token, 'token returned');
  return { token: res.body.token, app };
}

test('Full workflow: login, demo personas, create batch, list, logout', async (t) => {
  const { token, app } = await loginAs('TRAINING_CENTRE');
  const request = supertest(app);

  // demo personas
  const demoRes = await request.get('/api/auth/demo-personas').set('Authorization', `Bearer ${token}`).expect(200);
  assert.ok(Array.isArray(demoRes.body.personas), 'personas array');

  // create full batch with CSV text (single valid row)
  const csv = 'Name,Phone Number,Date of Birth,Course Name,Course Code\nJohn Doe,+911234567890,01/01/1990,Test Course,TC101';
  const batchRes = await request
    .post('/api/batches')
    .set('Authorization', `Bearer ${token}`)
    .send({
      batchName: 'FullBatch',
      courseName: 'Test Course',
      courseCode: 'TC101',
      cohortEndDate: '2024-12-31',
      csvText: csv,
    })
    .expect(201);
  assert.ok(batchRes.body.batch, 'batch created');

  // list batches and verify the new batch appears
  const listRes = await request.get('/api/batches').set('Authorization', `Bearer ${token}`).expect(200);
  const found = listRes.body.batches.find((b: any) => b.batchName === 'FullBatch');
  assert.ok(found, 'created batch present in list');

  // logout
  const logoutRes = await request.post('/api/auth/logout').set('Authorization', `Bearer ${token}`).expect(200);
  assert.equal(logoutRes.body.ok, true);
});
