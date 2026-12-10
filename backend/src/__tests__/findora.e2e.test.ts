import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import Jimp from 'jimp';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createApp } from '../app.js';
import { closeDb, setDbForTesting } from '../db/database.js';
import { ensureSeedData } from '../db/seed.js';

let app: ReturnType<typeof createApp>;
let tmpDir: string;
let blackCaseLostImgPath: string;
let blackCaseFoundImgPath: string;
let redBookImgPath: string;
let badTextFilePath: string;

async function makeTestPng(filePath: string, bgHex: number, fgHex: number): Promise<void> {
  const img = new Jimp(120, 90, bgHex);
  for (let y = 20; y < 70; y++) {
    for (let x = 30; x < 90; x++) {
      img.setPixelColor(fgHex, x, y);
    }
  }
  await img.writeAsync(filePath);
}

describe('FINDORA AI End-to-End Platform & Multi-Agent Tests', () => {
  let studentToken = '';
  let finderToken = '';
  let staffToken = '';
  let adminToken = '';
  let electronicsCatId = '';
  let booksCatId = '';
  let lostReportId = '';
  let matchId = '';
  let claimId = '';
  let recoveryId = '';
  let handoverCode = '';

  beforeAll(async () => {
    tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'findora-test-'));
    const db = new DatabaseSync(':memory:');
    setDbForTesting(db);
    await ensureSeedData();
    app = createApp();

    blackCaseLostImgPath = path.join(tmpDir, 'earbud-lost.png');
    blackCaseFoundImgPath = path.join(tmpDir, 'earbud-found.png');
    redBookImgPath = path.join(tmpDir, 'red-book.png');
    badTextFilePath = path.join(tmpDir, 'malicious.txt');

    await makeTestPng(blackCaseLostImgPath, 0xf2f4f8ff, 0x15171cff);
    await makeTestPng(blackCaseFoundImgPath, 0xf0f2f6ff, 0x171920ff);
    await makeTestPng(redBookImgPath, 0xffffffff, 0xcd3038ff);
    fs.writeFileSync(badTextFilePath, 'not an image');

    const catRes = await request(app).get('/api/reports/categories');
    const cats = catRes.body.categories as Array<{ id: string; slug: string }>;
    electronicsCatId = cats.find((c) => c.slug === 'electronics')!.id;
    booksCatId = cats.find((c) => c.slug === 'books-and-notebooks')!.id;
  });

  afterAll(() => {
    closeDb();
    fs.rmSync(tmpDir, { recursive: true, force: true });
  });

  it('1. Registers a new student, logs in seeded staff & admin, and supports password reset', async () => {
    const regRes = await request(app).post('/api/auth/register').send({
      email: 'newstudent@university.edu',
      password: 'StrongPassword123!',
      fullName: 'Rohan Mehta',
      campusId: 'STU-2026-9001',
      department: 'Electrical Engineering',
    });
    expect(regRes.status).toBe(201);
    expect(regRes.body.token).toBeTruthy();
    expect(regRes.body.user.emailVerified).toBe(true);
    expect(regRes.body.user.password_hash).toBeUndefined();
    studentToken = regRes.body.token;

    // Duplicate registration rejected
    const dupReg = await request(app).post('/api/auth/register').send({
      email: 'newstudent@university.edu',
      password: 'StrongPassword123!',
      fullName: 'Rohan Mehta',
    });
    expect(dupReg.status).toBe(409);

    // Register a second student (finder)
    const finderRes = await request(app).post('/api/auth/register').send({
      email: 'finder2@university.edu',
      password: 'StrongPassword123!',
      fullName: 'Priya Nair',
    });
    expect(finderRes.status).toBe(201);
    finderToken = finderRes.body.token;

    // Login seeded staff and admin
    const staffLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'staff@university.edu', password: 'Password123!' });
    expect(staffLogin.status).toBe(200);
    staffToken = staffLogin.body.token;

    const adminLogin = await request(app)
      .post('/api/auth/login')
      .send({ email: 'admin@university.edu', password: 'Password123!' });
    expect(adminLogin.status).toBe(200);
    adminToken = adminLogin.body.token;

    // Forgot & reset password flow
    const forgotRes = await request(app)
      .post('/api/auth/forgot-password')
      .send({ email: 'newstudent@university.edu' });
    expect(forgotRes.status).toBe(200);
    expect(forgotRes.body.devResetToken).toBeTruthy();

    const resetRes = await request(app).post('/api/auth/reset-password').send({
      token: forgotRes.body.devResetToken,
      newPassword: 'UpdatedPassword123!',
    });
    expect(resetRes.status).toBe(200);
  });

  it('2. Rejects invalid forms, unsupported file formats, and unauthorized RBAC access', async () => {
    // Missing description / invalid payload
    const badLost = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('itemName', 'A')
      .field('categoryId', electronicsCatId);
    expect(badLost.status).toBe(400);

    // Unsupported image format (.txt)
    const badFile = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('itemName', 'Test Headphones')
      .field('categoryId', electronicsCatId)
      .field('publicDescription', 'Black over-ear wireless headphones lost near cafeteria.')
      .field('lastSeenLocation', 'Cafeteria')
      .field('lostAt', new Date().toISOString())
      .attach('image', badTextFilePath);
    expect(badFile.status).toBe(400);

    // Student blocked from admin and staff endpoints
    const adminBlocked = await request(app)
      .get('/api/admin/overview')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(adminBlocked.status).toBe(403);

    const staffBlocked = await request(app)
      .get('/api/staff/inventory')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(staffBlocked.status).toBe(403);
  });

  it('3. Submits lost & found items, triggers AI vision + 6-agent matching + deduplicated notifications', async () => {
    const lostTime = new Date(Date.now() - 3 * 3600 * 1000).toISOString();
    const foundTime = new Date(Date.now() - 1 * 3600 * 1000).toISOString();

    const lostRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('itemName', 'Sony Matte Black Wireless Earbud Case')
      .field('categoryId', electronicsCatId)
      .field('publicDescription', 'Matte black Sony wireless earbud charging case left at Engineering Hall computer lab.')
      .field('lastSeenLocation', 'Engineering Hall Computer Lab')
      .field('lostAt', lostTime)
      .field('identifyingCharacteristics', 'Matte black compact oval charging case')
      .field('privateOwnershipClues', 'Silver star sticker inside lid and serial ending 4491')
      .attach('image', blackCaseLostImgPath);

    expect(lostRes.status).toBe(201);
    expect(lostRes.body.report.report_code).toMatch(/^LST-/);
    expect(lostRes.body.aiPipeline.imageAnalysis).toBeTruthy();
    expect(lostRes.body.aiPipeline.imageAnalysis.mode).toBe('local-vision-fallback');
    lostReportId = lostRes.body.report.id;

    // Duplicate lost report guard (within 10 minutes)
    const dupLost = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('itemName', 'Sony Matte Black Wireless Earbud Case')
      .field('categoryId', electronicsCatId)
      .field('publicDescription', 'Matte black Sony wireless earbud charging case left at Engineering Hall computer lab.')
      .field('lastSeenLocation', 'Engineering Hall Computer Lab')
      .field('lostAt', lostTime);
    expect(dupLost.status).toBe(409);

    // Finder submits matching found item
    const foundRes = await request(app)
      .post('/api/reports/found')
      .set('Authorization', `Bearer ${finderToken}`)
      .field('itemName', 'Sony Black Wireless Earbud Charging Case')
      .field('categoryId', electronicsCatId)
      .field('publicDescription', 'Found a matte black Sony wireless earbud charging case beside workstation 12 in Engineering Hall.')
      .field('foundLocation', 'Engineering Hall CS Building')
      .field('foundAt', foundTime)
      .field('visibleCharacteristics', 'Matte black oval case')
      .field('privateSensitiveDetails', 'Silver star sticker inside lid and serial ending 4491')
      .field('possessionStatus', 'turned_in_security')
      .attach('image', blackCaseFoundImgPath);

    expect(foundRes.status).toBe(201);
    expect(foundRes.body.aiPipeline.actionableMatchCount).toBeGreaterThanOrEqual(1);
    expect(foundRes.body.aiPipeline.notificationsSent).toBeGreaterThanOrEqual(1);

    // Student cannot read finder's private report directly (403)
    const unauthorizedReport = await request(app)
      .get(`/api/reports/found/${foundRes.body.report.id}`)
      .set('Authorization', `Bearer ${studentToken}`);
    expect(unauthorizedReport.status).toBe(403);

    // Check student matches & verify sensitive details are NOT leaked
    const matchesRes = await request(app)
      .get('/api/matches')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(matchesRes.status).toBe(200);
    const targetMatch = (matchesRes.body.matches as Array<{
      id: string;
      totalScore: number;
      confidenceTier: string;
      lostItem: { id: string };
      foundItem: Record<string, unknown>;
    }>).find((m) => m.lostItem.id === lostReportId);

    expect(targetMatch).toBeTruthy();
    expect(targetMatch!.totalScore).toBeGreaterThanOrEqual(0.7);
    expect(targetMatch!.confidenceTier).toBe('high');
    expect(targetMatch!.foundItem.private_sensitive_details).toBeUndefined();
    matchId = targetMatch!.id;

    // Student received notification & re-evaluating does not duplicate notifications
    const notifBefore = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(notifBefore.body.unreadCount).toBeGreaterThanOrEqual(1);

    await request(app)
      .post('/api/matches/re-evaluate')
      .set('Authorization', `Bearer ${adminToken}`);

    const notifAfter = await request(app)
      .get('/api/notifications')
      .set('Authorization', `Bearer ${studentToken}`);
    expect(notifAfter.body.notifications.length).toBe(notifBefore.body.notifications.length);
  });

  it('4. Handles no-match scenario cleanly', async () => {
    const noMatchRes = await request(app)
      .post('/api/reports/lost')
      .set('Authorization', `Bearer ${studentToken}`)
      .field('itemName', 'Rare Quantum Thermodynamics Hardcover Textbook')
      .field('categoryId', booksCatId)
      .field('publicDescription', 'Red hardcover physics textbook with handwritten margin equations.')
      .field('lastSeenLocation', 'Sports Complex Bleachers')
      .field('lostAt', new Date().toISOString())
      .attach('image', redBookImgPath);

    expect(noMatchRes.status).toBe(201);
    expect(noMatchRes.body.report.status).toBe('no_match_found');
  });

  it('5. Completes ownership verification, admin review, staff collection scheduling, and recovery confirmation', async () => {
    // Initiate claim
    const claimRes = await request(app)
      .post('/api/claims')
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ matchId });
    expect(claimRes.status).toBe(201);
    claimId = claimRes.body.claim.id;
    const questions = claimRes.body.questions as Array<{ id: string; questionText: string }>;
    expect(questions.length).toBeGreaterThanOrEqual(2);
    // Answers must never be exposed in question payload
    expect((questions[0] as Record<string, unknown>).expected_answer_encrypted).toBeUndefined();

    // Wrong answers fail verification
    const wrongVerify = await request(app)
      .post(`/api/claims/${claimId}/verify`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        answers: questions.map((q) => ({ questionId: q.id, answer: 'completely wrong detail xyz' })),
      });
    expect(wrongVerify.status).toBe(200);
    expect(wrongVerify.body.outcome).toBe('verification_failed');

    // Correct answers pass verification, and because Electronics is high-value, staff/admin review is required
    const correctVerify = await request(app)
      .post(`/api/claims/${claimId}/verify`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({
        answers: questions.map((q, idx) => ({
          questionId: q.id,
          answer:
            idx < 2
              ? 'Silver star sticker inside lid and serial ending 4491'
              : 'Engineering Hall Computer Lab',
        })),
      });
    expect(correctVerify.status).toBe(200);
    expect(correctVerify.body.outcome).toBe('verification_passed');
    expect(correctVerify.body.requiresStaffReview).toBe(true);

    // Admin reviews and approves claim
    const approveRes = await request(app)
      .post(`/api/admin/claims/${claimId}/decision`)
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ decision: 'approve', notes: 'Ownership verified against serial 4491.' });
    expect(approveRes.status).toBe(200);
    expect(approveRes.body.recovery).toBeTruthy();
    recoveryId = approveRes.body.recovery.id;
    handoverCode = approveRes.body.recovery.handover_code;

    // Staff verifies physical possession and schedules desk
    const schedRes = await request(app)
      .post(`/api/staff/claims/${claimId}/schedule-collection`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({
        collectionLocation: 'Central Security Office Counter 1',
        collectionWindow: 'Today 10:00 AM - 06:00 PM',
      });
    expect(schedRes.status).toBe(200);

    const possRes = await request(app)
      .post(`/api/recovery/${recoveryId}/action`)
      .set('Authorization', `Bearer ${staffToken}`)
      .send({ action: 'verify_possession' });
    expect(possRes.status).toBe(200);
    expect(possRes.body.record.staff_verified_possession).toBe(1);

    // Student confirms recovery with wrong code -> rejected
    const badConfirm = await request(app)
      .post(`/api/recovery/${recoveryId}/action`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ action: 'confirm_recovered', handoverCode: 'FND-000000' });
    expect(badConfirm.status).toBe(400);

    // Student confirms recovery with valid handover code -> item_recovered!
    const goodConfirm = await request(app)
      .post(`/api/recovery/${recoveryId}/action`)
      .set('Authorization', `Bearer ${studentToken}`)
      .send({ action: 'confirm_recovered', handoverCode });
    expect(goodConfirm.status).toBe(200);
    expect(goodConfirm.body.record.status).toBe('item_recovered');

    // Verify admin agent logs and configurable weights validation
    const badWeights = await request(app)
      .put('/api/admin/weights')
      .set('Authorization', `Bearer ${adminToken}`)
      .send({ image: 0.9, description: 0.5, category: 0.1, location: 0.1, time: 0.1, characteristics: 0.1 });
    expect(badWeights.status).toBe(400);

    const agentsRes = await request(app)
      .get('/api/admin/agents')
      .set('Authorization', `Bearer ${adminToken}`);
    expect(agentsRes.status).toBe(200);
    expect(agentsRes.body.tasks.length).toBeGreaterThanOrEqual(5);
  });
});
