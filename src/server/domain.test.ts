import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSignedDownloadToken,
  evaluateBatchTransition,
  extractRawRowsFromCsv,
  generateCertificateNumber,
  isValidCertificateNumberFormat,
  normalizeIndianPhone,
  normalizePastDate,
  requiresQualityScrutiny,
  sanitizePublicVerification,
  validateSpreadsheetMatrix,
  verifySignedDownloadToken,
} from './domain';
import type { DemoUser } from '../shared/types';

const anika: DemoUser = {
  id: 'anika',
  name: 'Anika Kulkarni',
  role: 'TRAINING_CENTRE',
  roleLabel: 'Training Centre',
  district: 'Pune',
  centreId: 'ctr-1',
  centreName: 'Sahyadri',
  email: 'anika@certiflow.in',
};

const dev: DemoUser = {
  id: 'dev',
  name: 'Dev Deshmukh',
  role: 'DISTRICT_OFFICER',
  roleLabel: 'District Officer',
  district: 'Pune',
  centreId: null,
  centreName: null,
  email: 'dev@certiflow.in',
};

const neha: DemoUser = {
  id: 'neha',
  name: 'Neha Verma',
  role: 'QUALITY_TEAM',
  roleLabel: 'Quality Team',
  district: 'Statewide',
  centreId: null,
  centreName: null,
  email: 'neha@certiflow.in',
};

const farah: DemoUser = {
  id: 'farah',
  name: 'Farah Siddiqui',
  role: 'STATE_OFFICE',
  roleLabel: 'State Office',
  district: 'Statewide',
  centreId: null,
  centreName: null,
  email: 'farah@certiflow.in',
};

test('phone and past-date normalization handle valid and invalid inputs', () => {
  assert.equal(normalizeIndianPhone('9823010100'), '+919823010100');
  assert.equal(normalizeIndianPhone('+91 98230-10100'), '+919823010100');
  assert.equal(normalizeIndianPhone('09823010100'), '+919823010100');
  assert.equal(normalizeIndianPhone('12345'), null);
  assert.equal(normalizeIndianPhone('5123456789'), null);

  const refDate = new Date('2026-11-20T00:00:00Z');
  assert.equal(normalizePastDate('15/06/2001', refDate), '2001-06-15');
  assert.equal(normalizePastDate('2001-06-15', refDate), '2001-06-15');
  assert.equal(normalizePastDate('2026-11-20', refDate), null);
  assert.equal(normalizePastDate('2030-01-01', refDate), null);
  assert.equal(normalizePastDate('31/02/2001', refDate), null);
});

test('Moment 1: spreadsheet validation enforces Decision 1 columns and fails atomically on bad rows', () => {
  const csv = [
    'Name,Phone Number,Date of Birth,Course Name,Course Code',
    'Rohan Kulkarni,9823011101,15/06/2001,Plumbing & Sanitation,PLM102',
    'Sneha Patil,12345,1999-04-20,Plumbing & Sanitation,PLM102',
    'Amit Shinde,9823011103,2030-01-01,Plumbing & Sanitation,PLM102',
    'Priya More,9823011101,12/08/2000,Plumbing & Sanitation,PLM102',
    'Karan Desai,9823011105,2002-03-11,Plumbing & Sanitation,P!',
  ].join('\n');

  const result = validateSpreadsheetMatrix(extractRawRowsFromCsv(csv));
  assert.equal(result.valid, false);
  assert.equal(result.rows.length, 0);
  assert.equal(result.errors.length, 4);
  assert.deepEqual(
    result.errors.map((e) => ({ row: e.rowNumber, field: e.field })),
    [
      { row: 3, field: 'phone' },
      { row: 4, field: 'dob' },
      { row: 5, field: 'phone' },
      { row: 6, field: 'courseCode' },
    ]
  );
});

test('Large batch threshold routes >=50 candidates through Quality Review', () => {
  assert.equal(requiresQualityScrutiny(12), false);
  assert.equal(requiresQualityScrutiny(49), false);
  assert.equal(requiresQualityScrutiny(50), true);
  assert.equal(requiresQualityScrutiny(60), true);
});

test('RBAC: enforces stage roles, duplicate officer prevention, and Quality Team clear-only rule', () => {
  const farahSkippingDistrict = evaluateBatchTransition({
    actor: farah,
    batch: {
      status: 'DISTRICT_REVIEW',
      district: 'Pune',
      centreId: 'ctr-1',
      candidateCount: 10,
      requiresQualityReview: false,
    },
    action: 'APPROVE',
    currentRoundApprovalsCount: 1,
    actorAlreadyApprovedCurrentRound: false,
  });
  assert.equal(farahSkippingDistrict.allowed, false);
  assert.equal(farahSkippingDistrict.httpStatus, 403);

  const duplicateOfficer = evaluateBatchTransition({
    actor: dev,
    batch: {
      status: 'DISTRICT_REVIEW',
      district: 'Pune',
      centreId: 'ctr-1',
      candidateCount: 10,
      requiresQualityReview: false,
    },
    action: 'APPROVE',
    currentRoundApprovalsCount: 1,
    actorAlreadyApprovedCurrentRound: true,
  });
  assert.equal(duplicateOfficer.allowed, false);
  assert.equal(duplicateOfficer.httpStatus, 409);

  const qualityReject = evaluateBatchTransition({
    actor: neha,
    batch: {
      status: 'QUALITY_REVIEW',
      district: 'Pune',
      centreId: 'ctr-1',
      candidateCount: 52,
      requiresQualityReview: true,
    },
    action: 'REJECT',
    currentRoundApprovalsCount: 2,
    actorAlreadyApprovedCurrentRound: false,
    reason: 'Cannot reject per AS-11',
  });
  assert.equal(qualityReject.allowed, false);
  assert.equal(qualityReject.httpStatus, 403);

  const qualityClear = evaluateBatchTransition({
    actor: neha,
    batch: {
      status: 'QUALITY_REVIEW',
      district: 'Pune',
      centreId: 'ctr-1',
      candidateCount: 52,
      requiresQualityReview: true,
    },
    action: 'CLEAR',
    currentRoundApprovalsCount: 2,
    actorAlreadyApprovedCurrentRound: false,
  });
  assert.equal(qualityClear.allowed, true);
  assert.equal(qualityClear.nextStatus, 'STATE_REVIEW');
});

test('Moment 6: resubmitting RETURNED batch bumps revision round and supersedes prior approvals', () => {
  const resubmit = evaluateBatchTransition({
    actor: anika,
    batch: {
      status: 'RETURNED',
      district: 'Pune',
      centreId: 'ctr-1',
      candidateCount: 5,
      requiresQualityReview: false,
    },
    action: 'SUBMIT',
    currentRoundApprovalsCount: 1,
    actorAlreadyApprovedCurrentRound: false,
  });
  assert.equal(resubmit.allowed, true);
  assert.equal(resubmit.nextStatus, 'DISTRICT_REVIEW');
  assert.equal(resubmit.newRevisionRoundIncrement, 1);
  assert.equal(resubmit.supersedePriorApprovals, true);
});

test('Security: cert number format, PII-free public verification, and signed expiring download tokens', () => {
  const certNo = generateCertificateNumber(new Date('2026-11-20T00:00:00Z'));
  assert.equal(isValidCertificateNumberFormat(certNo), true);
  assert.equal(isValidCertificateNumberFormat('BAD-ID'), false);

  const sanitized = sanitizePublicVerification(
    {
      certificateNumber: certNo,
      courseName: 'Solar PV System Installer',
      status: 'VALID',
      issuedAt: new Date('2026-11-20T10:00:00Z'),
    },
    certNo,
    false
  );

  assert.equal(sanitized.status, 'VALID');
  assert.equal(sanitized.courseName, 'Solar PV System Installer');
  assert.deepEqual(
    Object.keys(sanitized).sort(),
    ['cacheHit', 'certificateNumber', 'courseName', 'found', 'issuedAt', 'status', 'verifiedAt']
  );

  const token = createSignedDownloadToken(certNo, 'cand-uuid-1', 600);
  const nowSec = Math.floor(Date.now() / 1000);
  assert.equal(verifySignedDownloadToken(token, certNo, 'cand-uuid-1', nowSec), 'VALID');
  assert.equal(verifySignedDownloadToken('wrong-token', certNo, 'cand-uuid-1', nowSec), 'INVALID');
  assert.equal(verifySignedDownloadToken(token, certNo, 'cand-uuid-1', nowSec + 1000), 'EXPIRED');
});
