import { count } from 'drizzle-orm';
import type { DatabaseHandle } from '../db/client';
import {
  auditEvents,
  batchApprovals,
  batchCandidates,
  batches,
  certificates,
  users,
  whatsappDeliveries,
} from '../db/schema';
import type { DemoUser } from '../shared/types';
import { hashPassword } from './auth';
import { createSignedDownloadToken, requiresQualityScrutiny } from './domain';
import { generateCertificatePdf } from './pdf';

export const DEMO_USERS: DemoUser[] = [
  {
    id: 'anika',
    name: 'Anika Kulkarni',
    role: 'TRAINING_CENTRE',
    roleLabel: 'Training Centre',
    district: 'Pune',
    centreId: 'ctr-sahyadri-pune',
    centreName: 'Sahyadri Vocational Academy',
    email: 'anika@certiflow.in',
  },
  {
    id: 'dev',
    name: 'Dev Deshmukh',
    role: 'DISTRICT_OFFICER',
    roleLabel: 'District Officer',
    district: 'Pune',
    centreId: null,
    centreName: null,
    email: 'dev@certiflow.in',
  },
  {
    id: 'meera',
    name: 'Meera Nair',
    role: 'DISTRICT_OFFICER',
    roleLabel: 'District Officer',
    district: 'Pune',
    centreId: null,
    centreName: null,
    email: 'meera@certiflow.in',
  },
  {
    id: 'kabir',
    name: 'Kabir Joshi',
    role: 'DISTRICT_OFFICER',
    roleLabel: 'District Officer',
    district: 'Pune',
    centreId: null,
    centreName: null,
    email: 'kabir@certiflow.in',
  },
  {
    id: 'neha',
    name: 'Neha Verma',
    role: 'QUALITY_TEAM',
    roleLabel: 'Quality Team',
    district: 'Statewide',
    centreId: null,
    centreName: null,
    email: 'neha@certiflow.in',
  },
  {
    id: 'farah',
    name: 'Farah Siddiqui',
    role: 'STATE_OFFICE',
    roleLabel: 'State Office',
    district: 'Statewide',
    centreId: null,
    centreName: null,
    email: 'farah@certiflow.in',
  },
];

const FIRST_NAMES = [
  'Aarav', 'Vivaan', 'Aditya', 'Sai', 'Arjun', 'Reyansh', 'Ishaan', 'Shaurya',
  'Diya', 'Ananya', 'Aadhya', 'Pari', 'Myra', 'Kavya', 'Riya', 'Saanvi',
  'Pranav', 'Rohan', 'Tanvi', 'Nikhil', 'Pooja', 'Siddharth', 'Sneha', 'Karan',
  'Mansi', 'Omkar', 'Shruti', 'Harsh', 'Gauri', 'Yash', 'Trupti', 'Sagar',
];
const LAST_NAMES = [
  'Shinde', 'More', 'Patil', 'Jadhav', 'Pawar', 'Kadam', 'Bhosale', 'Kulkarni',
  'Sawant', 'Gaikwad', 'Chavan', 'Kale', 'Gokhale', 'Mane', 'Salunkhe', 'Desai',
];

function makeCandidates(
  courseName: string,
  courseCode: string,
  countNum: number,
  phoneStart: number
) {
  return Array.from({ length: countNum }, (_, idx) => {
    const first = FIRST_NAMES[idx % FIRST_NAMES.length];
    const last = LAST_NAMES[(idx * 3 + 1) % LAST_NAMES.length];
    const year = 1998 + (idx % 7);
    const month = String(1 + (idx % 12)).padStart(2, '0');
    const day = String(1 + ((idx * 3) % 27)).padStart(2, '0');
    return {
      rowNumber: idx + 2,
      fullName: `${first} ${last}`,
      phone: `+91${String(phoneStart + idx)}`,
      dob: `${year}-${month}-${day}`,
      courseName,
      courseCode,
    };
  });
}

export async function seedDemoData(
  handle: DatabaseHandle,
  options?: { verifyBaseUrl?: string; storageDir?: string }
): Promise<void> {
  const verifyBaseUrl = options?.verifyBaseUrl || 'http://localhost:3000';
  const defaultPasswordHash = await hashPassword('demo1234');

  for (const u of DEMO_USERS) {
    await handle.db
      .insert(users)
      .values({
        id: u.id,
        name: u.name,
        role: u.role,
        roleLabel: u.roleLabel,
        district: u.district,
        centreId: u.centreId,
        centreName: u.centreName,
        email: u.email,
        passwordHash: defaultPasswordHash,
      })
      .onConflictDoNothing();
  }

  const [{ value: existingBatchCount }] = await handle.db
    .select({ value: count() })
    .from(batches);

  if (existingBatchCount > 0) {
    return;
  }

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600_000);
  const hoursAhead = (h: number) => new Date(now + h * 3600_000);

  // 1. Batch ready for 2nd District Officer approval (1/2 approved by Dev)
  const [batch104] = await handle.db
    .insert(batches)
    .values({
      batchCode: 'PSM-B-2026-104',
      batchName: 'Pune Solar Cohort Nov-12',
      centreId: 'ctr-sahyadri-pune',
      centreName: 'Sahyadri Vocational Academy',
      district: 'Pune',
      courseName: 'Solar PV System Installer',
      courseCode: 'SOL101',
      cohortEndDate: '2026-11-12',
      status: 'DISTRICT_REVIEW',
      revisionRound: 1,
      version: 2,
      candidateCount: 12,
      requiresQualityReview: requiresQualityScrutiny(12),
      stageEnteredAt: hoursAgo(6),
      slaDeadlineAt: hoursAhead(42),
      slaBreached: false,
      createdBy: 'anika',
      createdAt: hoursAgo(7),
      updatedAt: hoursAgo(4),
    })
    .returning();

  await handle.db.insert(batchCandidates).values(
    makeCandidates('Solar PV System Installer', 'SOL101', 12, 9823010100).map((c) => ({
      batchId: batch104.id,
      ...c,
    }))
  );

  await handle.db.insert(batchApprovals).values({
    batchId: batch104.id,
    revisionRound: 1,
    officerId: 'dev',
    officerName: 'Dev Deshmukh',
    officerRole: 'DISTRICT_OFFICER',
    decision: 'APPROVED',
    reason: 'Attendance registers verified.',
    superseded: false,
    createdAt: hoursAgo(4),
  });

  await handle.db.insert(auditEvents).values([
    {
      requestId: 'seed',
      batchId: batch104.id,
      actorId: 'anika',
      actorName: 'Anika Kulkarni',
      actorRole: 'TRAINING_CENTRE',
      action: 'BATCH_SUBMITTED',
      details: { batchCode: batch104.batchCode, candidateCount: 12, revisionRound: 1 },
      createdAt: hoursAgo(6),
    },
    {
      requestId: 'seed',
      batchId: batch104.id,
      actorId: 'dev',
      actorName: 'Dev Deshmukh',
      actorRole: 'DISTRICT_OFFICER',
      action: 'DISTRICT_APPROVED',
      details: { approvals: '1/2', revisionRound: 1 },
      createdAt: hoursAgo(4),
    },
  ]);

  // 2. Batch sitting untouched past SLA -> Escalated to State Office
  const [batch101] = await handle.db
    .insert(batches)
    .values({
      batchCode: 'PSM-B-2026-101',
      batchName: 'Pune Electrician Cohort Nov-08',
      centreId: 'ctr-sahyadri-pune',
      centreName: 'Sahyadri Vocational Academy',
      district: 'Pune',
      courseName: 'Industrial Electrician (L4)',
      courseCode: 'ELC401',
      cohortEndDate: '2026-11-08',
      status: 'DISTRICT_REVIEW',
      revisionRound: 1,
      version: 1,
      candidateCount: 8,
      requiresQualityReview: false,
      stageEnteredAt: hoursAgo(64),
      slaDeadlineAt: hoursAgo(16),
      slaBreached: true,
      slaEscalatedAt: hoursAgo(15),
      createdBy: 'anika',
      createdAt: hoursAgo(65),
      updatedAt: hoursAgo(15),
    })
    .returning();

  await handle.db.insert(batchCandidates).values(
    makeCandidates('Industrial Electrician (L4)', 'ELC401', 8, 9823020200).map((c) => ({
      batchId: batch101.id,
      ...c,
    }))
  );

  await handle.db.insert(auditEvents).values([
    {
      requestId: 'seed',
      batchId: batch101.id,
      actorId: 'anika',
      actorName: 'Anika Kulkarni',
      actorRole: 'TRAINING_CENTRE',
      action: 'BATCH_SUBMITTED',
      details: { batchCode: batch101.batchCode, candidateCount: 8 },
      createdAt: hoursAgo(64),
    },
    {
      requestId: 'seed',
      batchId: batch101.id,
      actorId: 'system-sla-monitor',
      actorName: 'SLA Monitor',
      actorRole: 'system',
      action: 'SLA_BREACHED',
      details: { batchCode: batch101.batchCode, stalledStage: 'DISTRICT_REVIEW' },
      createdAt: hoursAgo(15),
    },
  ]);

  // 3. Large batch (52 candidates >= 50) awaiting Quality Team (Neha)
  const [batch102] = await handle.db
    .insert(batches)
    .values({
      batchCode: 'PSM-B-2026-102',
      batchName: 'Pune CNC Large Cohort Nov-10',
      centreId: 'ctr-sahyadri-pune',
      centreName: 'Sahyadri Vocational Academy',
      district: 'Pune',
      courseName: 'CNC Machine Tool Operator',
      courseCode: 'CNC502',
      cohortEndDate: '2026-11-10',
      status: 'QUALITY_REVIEW',
      revisionRound: 1,
      version: 3,
      candidateCount: 52,
      requiresQualityReview: requiresQualityScrutiny(52),
      stageEnteredAt: hoursAgo(5),
      slaDeadlineAt: hoursAhead(43),
      slaBreached: false,
      createdBy: 'anika',
      createdAt: hoursAgo(20),
      updatedAt: hoursAgo(5),
    })
    .returning();

  await handle.db.insert(batchCandidates).values(
    makeCandidates('CNC Machine Tool Operator', 'CNC502', 52, 9823030300).map((c) => ({
      batchId: batch102.id,
      ...c,
    }))
  );

  await handle.db.insert(batchApprovals).values([
    {
      batchId: batch102.id,
      revisionRound: 1,
      officerId: 'dev',
      officerName: 'Dev Deshmukh',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Practical lab logs verified.',
      superseded: false,
      createdAt: hoursAgo(10),
    },
    {
      batchId: batch102.id,
      revisionRound: 1,
      officerId: 'meera',
      officerName: 'Meera Nair',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Quorum met; routed to Quality Team (>=50 candidates).',
      superseded: false,
      createdAt: hoursAgo(5),
    },
  ]);

  await handle.db.insert(auditEvents).values([
    {
      requestId: 'seed',
      batchId: batch102.id,
      actorId: 'meera',
      actorName: 'Meera Nair',
      actorRole: 'DISTRICT_OFFICER',
      action: 'DISTRICT_QUORUM_REACHED',
      details: { routedTo: 'QUALITY_REVIEW', candidateCount: 52 },
      createdAt: hoursAgo(5),
    },
  ]);

  // 4. Batch awaiting State Office Final Approval (Farah)
  const [batch103] = await handle.db
    .insert(batches)
    .values({
      batchCode: 'PSM-B-2026-103',
      batchName: 'Pune Healthcare Cohort Nov-11',
      centreId: 'ctr-sahyadri-pune',
      centreName: 'Sahyadri Vocational Academy',
      district: 'Pune',
      courseName: 'General Duty Healthcare Assistant',
      courseCode: 'HCA201',
      cohortEndDate: '2026-11-11',
      status: 'STATE_REVIEW',
      revisionRound: 1,
      version: 3,
      candidateCount: 6,
      requiresQualityReview: false,
      stageEnteredAt: hoursAgo(3),
      slaDeadlineAt: hoursAhead(45),
      slaBreached: false,
      createdBy: 'anika',
      createdAt: hoursAgo(18),
      updatedAt: hoursAgo(3),
    })
    .returning();

  await handle.db.insert(batchCandidates).values(
    makeCandidates('General Duty Healthcare Assistant', 'HCA201', 6, 9823040400).map((c) => ({
      batchId: batch103.id,
      ...c,
    }))
  );

  await handle.db.insert(batchApprovals).values([
    {
      batchId: batch103.id,
      revisionRound: 1,
      officerId: 'meera',
      officerName: 'Meera Nair',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Clinical hours validated.',
      superseded: false,
      createdAt: hoursAgo(8),
    },
    {
      batchId: batch103.id,
      revisionRound: 1,
      officerId: 'kabir',
      officerName: 'Kabir Joshi',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Assessment sheets verified.',
      superseded: false,
      createdAt: hoursAgo(3),
    },
  ]);

  await handle.db.insert(auditEvents).values([
    {
      requestId: 'seed',
      batchId: batch103.id,
      actorId: 'kabir',
      actorName: 'Kabir Joshi',
      actorRole: 'DISTRICT_OFFICER',
      action: 'DISTRICT_QUORUM_REACHED',
      details: { routedTo: 'STATE_REVIEW' },
      createdAt: hoursAgo(3),
    },
  ]);

  // 5. Batch returned to Centre (Moment 6)
  const [batch100] = await handle.db
    .insert(batches)
    .values({
      batchCode: 'PSM-B-2026-100',
      batchName: 'Pune Retail Cohort Nov-05',
      centreId: 'ctr-sahyadri-pune',
      centreName: 'Sahyadri Vocational Academy',
      district: 'Pune',
      courseName: 'Retail Sales Associate',
      courseCode: 'RET104',
      cohortEndDate: '2026-11-05',
      status: 'RETURNED',
      revisionRound: 1,
      version: 3,
      candidateCount: 5,
      requiresQualityReview: false,
      stageEnteredAt: hoursAgo(12),
      slaDeadlineAt: hoursAhead(36),
      slaBreached: false,
      createdBy: 'anika',
      createdAt: hoursAgo(36),
      updatedAt: hoursAgo(12),
    })
    .returning();

  await handle.db.insert(batchCandidates).values(
    makeCandidates('Retail Sales Associate', 'RET104', 5, 9823050500).map((c) => ({
      batchId: batch100.id,
      ...c,
    }))
  );

  await handle.db.insert(batchApprovals).values([
    {
      batchId: batch100.id,
      revisionRound: 1,
      officerId: 'dev',
      officerName: 'Dev Deshmukh',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Initial check passed.',
      superseded: false,
      createdAt: hoursAgo(18),
    },
    {
      batchId: batch100.id,
      revisionRound: 1,
      officerId: 'kabir',
      officerName: 'Kabir Joshi',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'RETURNED',
      reason: 'Please verify candidate dates of birth and phone numbers before resubmission.',
      superseded: false,
      createdAt: hoursAgo(12),
    },
  ]);

  await handle.db.insert(auditEvents).values([
    {
      requestId: 'seed',
      batchId: batch100.id,
      actorId: 'kabir',
      actorName: 'Kabir Joshi',
      actorRole: 'DISTRICT_OFFICER',
      action: 'BATCH_RETURNED',
      reason: 'Please verify candidate dates of birth and phone numbers before resubmission.',
      details: { revisionRound: 1 },
      createdAt: hoursAgo(12),
    },
  ]);

  // 6. Issued batch with 4 real certificates + PDFs + WhatsApp receipts
  const [batch099] = await handle.db
    .insert(batches)
    .values({
      batchCode: 'PSM-B-2026-099',
      batchName: 'Pune Data Entry Cohort Nov-01',
      centreId: 'ctr-sahyadri-pune',
      centreName: 'Sahyadri Vocational Academy',
      district: 'Pune',
      courseName: 'Data Entry & Office Automation',
      courseCode: 'DEO101',
      cohortEndDate: '2026-11-01',
      status: 'ISSUED',
      revisionRound: 1,
      version: 4,
      candidateCount: 4,
      requiresQualityReview: false,
      stageEnteredAt: hoursAgo(26),
      slaDeadlineAt: hoursAhead(22),
      slaBreached: false,
      createdBy: 'anika',
      createdAt: hoursAgo(50),
      updatedAt: hoursAgo(26),
    })
    .returning();

  const seeded099Candidates = await handle.db
    .insert(batchCandidates)
    .values(
      makeCandidates('Data Entry & Office Automation', 'DEO101', 4, 9823090900).map((c) => ({
        batchId: batch099.id,
        ...c,
      }))
    )
    .returning();

  await handle.db.insert(batchApprovals).values([
    {
      batchId: batch099.id,
      revisionRound: 1,
      officerId: 'dev',
      officerName: 'Dev Deshmukh',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Verified.',
      superseded: false,
      createdAt: hoursAgo(32),
    },
    {
      batchId: batch099.id,
      revisionRound: 1,
      officerId: 'meera',
      officerName: 'Meera Nair',
      officerRole: 'DISTRICT_OFFICER',
      decision: 'APPROVED',
      reason: 'Quorum met.',
      superseded: false,
      createdAt: hoursAgo(30),
    },
    {
      batchId: batch099.id,
      revisionRound: 1,
      officerId: 'farah',
      officerName: 'Farah Siddiqui',
      officerRole: 'STATE_OFFICE',
      decision: 'APPROVED',
      reason: 'Final state approval granted.',
      superseded: false,
      createdAt: hoursAgo(26),
    },
  ]);

  const seedCertNumbers = [
    'CERT-202611-A1B2C301',
    'CERT-202611-A1B2C302',
    'CERT-202611-A1B2C303',
    'CERT-202611-A1B2C304',
  ];

  for (let i = 0; i < seeded099Candidates.length; i++) {
    const cand = seeded099Candidates[i];
    const certNumber = seedCertNumbers[i];
    const issuedAt = hoursAgo(25);
    const downloadToken = createSignedDownloadToken(certNumber, cand.id);
    const pdfRes = await generateCertificatePdf(
      {
        certificateNumber: certNumber,
        candidateName: cand.fullName,
        courseName: cand.courseName,
        completionDate: issuedAt,
        verifyBaseUrl,
      },
      options?.storageDir
    );

    const [cert] = await handle.db
      .insert(certificates)
      .values({
        certificateNumber: certNumber,
        batchId: batch099.id,
        candidateId: cand.id,
        candidateName: cand.fullName,
        candidatePhone: cand.phone,
        courseName: cand.courseName,
        courseCode: cand.courseCode,
        centreName: batch099.centreName,
        district: batch099.district,
        status: 'VALID',
        pdfPath: pdfRes.pdfPath,
        pdfSha256: pdfRes.sha256,
        downloadToken,
        issuedAt,
      })
      .returning();

    await handle.db.insert(whatsappDeliveries).values({
      certificateId: cert.id,
      batchId: batch099.id,
      recipientPhone: cand.phone,
      recipientName: cand.fullName,
      status: 'DELIVERED',
      attempts: 1,
      maxAttempts: 3,
      providerMessageId: `wamid.psm.seed${i + 1}`,
      messageBody: `Your Pragati Skills Mission certificate (${certNumber}) for ${cand.courseName} is ready. Open to download: /certificates/${certNumber}/download?token=${downloadToken}`,
      deliveredAt: hoursAgo(25),
    });

    await handle.db.insert(auditEvents).values({
      requestId: 'seed',
      batchId: batch099.id,
      certificateId: cert.id,
      actorId: 'system-worker',
      actorName: 'Issuance Worker',
      actorRole: 'system',
      action: 'CERTIFICATE_ISSUED',
      details: { certificateNumber: certNumber },
      createdAt: hoursAgo(25),
    });
  }
}
