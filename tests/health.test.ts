import { test } from 'node:test';
import assert from 'node:assert/strict';
import supertest from 'supertest';
import { buildTestApp } from '../src/server/start-server';

test('Health endpoint returns status ok with dbDialect and cacheMode', async () => {
  const app = await buildTestApp();
  const request = supertest(app);
  const res = await request.get('/api/health').expect(200);
  assert.equal(res.body.status, 'ok');
  assert.ok(typeof res.body.dbDialect === 'string');
  assert.ok(typeof res.body.cacheMode === 'string');
});

