import fs from 'node:fs';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import Jimp from 'jimp';
import { config } from '../config.js';
import { getDb } from './database.js';
import { generateId, generateReportCode } from '../utils/crypto.js';
import { orchestrateNewReportPipeline } from '../agents/orchestrator.js';

const CATEGORIES = [
  { name: 'Electronics', slug: 'electronics', description: 'Phones, laptops, earbuds, chargers, smartwatches', icon: 'Smartphone', sort: 1 },
  { name: 'ID Cards', slug: 'id-cards', description: 'Student IDs, library cards, access badges', icon: 'CreditCard', sort: 2 },
  { name: 'Wallets', slug: 'wallets', description: 'Wallets, cardholders, purses', icon: 'Wallet', sort: 3 },
  { name: 'Books and notebooks', slug: 'books-and-notebooks', description: 'Textbooks, lab manuals, journals', icon: 'BookOpen', sort: 4 },
  { name: 'Bags', slug: 'bags', description: 'Backpacks, tote bags, laptop sleeves', icon: 'Backpack', sort: 5 },
  { name: 'Clothing', slug: 'clothing', description: 'Jackets, hoodies, scarves, caps', icon: 'Shirt', sort: 6 },
  { name: 'Jewellery and accessories', slug: 'jewellery-and-accessories', description: 'Watches, glasses, rings, bracelets', icon: 'Watch', sort: 7 },
  { name: 'Keys', slug: 'keys', description: 'Dorm keys, car fobs, keychains', icon: 'Key', sort: 8 },
  { name: 'Other', slug: 'other', description: 'Water bottles, umbrellas, miscellaneous items', icon: 'Package', sort: 9 },
];

async function createSamplePng(
  filename: string,
  bgHex: number,
  fgHex: number,
  accentHex: number,
  shape: 'oval' | 'rect' | 'bag',
): Promise<{ filePath: string; sizeBytes: number }> {
  fs.mkdirSync(config.uploadDir, { recursive: true });
  const filePath = path.join(config.uploadDir, filename);
  const img = new Jimp(160, 120, bgHex);

  const startX = shape === 'bag' ? 35 : 42;
  const endX = shape === 'bag' ? 125 : 118;
  const startY = shape === 'oval' ? 28 : 22;
  const endY = shape === 'oval' ? 92 : 98;

  for (let y = startY; y < endY; y++) {
    for (let x = startX; x < endX; x++) {
      if (shape === 'oval') {
        const dx = (x - 80) / 38;
        const dy = (y - 60) / 32;
        if (dx * dx + dy * dy <= 1) {
          img.setPixelColor(y === 56 ? accentHex : fgHex, x, y);
        }
      } else {
        img.setPixelColor(y > 48 && y < 54 ? accentHex : fgHex, x, y);
      }
    }
  }

  await img.writeAsync(filePath);
  const stat = fs.statSync(filePath);
  return { filePath, sizeBytes: stat.size };
}

export async function ensureSeedData(): Promise<void> {
  const db = getDb();

  for (const cat of CATEGORIES) {
    const existing = db.prepare('SELECT id FROM item_categories WHERE slug = ?').get(cat.slug);
    if (!existing) {
      db.prepare(
        `INSERT INTO item_categories (id, name, slug, description, icon, sort_order)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(generateId(), cat.name, cat.slug, cat.description, cat.icon, cat.sort);
    }
  }

  const userCount = (db.prepare('SELECT COUNT(*) as cnt FROM users').get() as { cnt: number }).cnt;
  if (userCount > 0) return;

  const passwordHash = bcrypt.hashSync('Password123!', 10);

  const users = [
    {
      id: generateId(),
      email: 'student@university.edu',
      role: 'student',
      fullName: 'Aarav Sharma',
      campusId: 'STU-2026-1042',
      department: 'Computer Science',
      campusZone: 'Main Library',
    },
    {
      id: generateId(),
      email: 'maya@university.edu',
      role: 'student',
      fullName: 'Maya Lin',
      campusId: 'STU-2026-2088',
      department: 'Architecture',
      campusZone: 'Student Union',
    },
    {
      id: generateId(),
      email: 'staff@university.edu',
      role: 'staff',
      fullName: 'Elena Vance',
      campusId: 'STF-SEC-019',
      department: 'Campus Security & Lost & Found',
      campusZone: 'Central Security Office',
    },
    {
      id: generateId(),
      email: 'admin@university.edu',
      role: 'admin',
      fullName: 'Dr. Marcus Chen',
      campusId: 'ADM-001',
      department: 'Student Affairs & AI Systems',
      campusZone: 'Administration Block',
    },
  ];

  for (const u of users) {
    db.prepare(
      `INSERT INTO users (id, email, password_hash, role, email_verified)
       VALUES (?, ?, ?, ?, 1)`,
    ).run(u.id, u.email, passwordHash, u.role);

    db.prepare(
      `INSERT INTO user_profiles (id, user_id, full_name, campus_id, department, campus_zone)
       VALUES (?, ?, ?, ?, ?, ?)`,
    ).run(generateId(), u.id, u.fullName, u.campusId, u.department, u.campusZone);
  }

  const getCatId = (slug: string) =>
    (db.prepare('SELECT id FROM item_categories WHERE slug = ?').get(slug) as { id: string }).id;

  const student = users[0];
  const finder = users[1];

  const now = Date.now();
  const hoursAgo = (h: number) => new Date(now - h * 3600 * 1000).toISOString();

  // Sample images generated cleanly on disk
  const earbudLostImg = await createSamplePng('seed-earbuds-lost.png', 0xf2f4f8ff, 0x16181dff, 0x20b486ff, 'oval');
  const earbudFoundImg = await createSamplePng('seed-earbuds-found.png', 0xeef0ffff, 0x1a1c22ff, 0x20b486ff, 'oval');
  const walletFoundImg = await createSamplePng('seed-wallet-found.png', 0xf7f8fcff, 0x7a4c30ff, 0xcda240ff, 'rect');
  const bagLostImg = await createSamplePng('seed-bag-lost.png', 0xf0f2f6ff, 0x142654ff, 0x4263ebff, 'bag');

  // 1. Aarav lost black wireless earbuds at Main Library
  const lostEarbudsId = generateId();
  db.prepare(
    `INSERT INTO lost_items (
      id, report_code, user_id, category_id, item_name, public_description,
      identifying_characteristics, private_ownership_clues, last_seen_location, lost_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    lostEarbudsId,
    generateReportCode('LST'),
    student.id,
    getCatId('electronics'),
    'Black Wireless Earbud Charging Case',
    'Matte black oval wireless earbud charging case left on a study desk near the second-floor quiet zone.',
    'Matte black finish, tiny green LED indicator on front, USB-C port on bottom',
    'Blue astronaut sticker inside the lid and engraved initials AS on hinge',
    'Main Library 2nd Floor Quiet Zone',
    hoursAgo(8),
  );
  db.prepare(
    `INSERT INTO item_images (id, item_type, item_id, uploader_id, file_path, original_filename, mime_type, size_bytes)
     VALUES (?, 'lost', ?, ?, ?, 'black-earbud-case.png', 'image/png', ?)`,
  ).run(generateId(), lostEarbudsId, student.id, earbudLostImg.filePath, earbudLostImg.sizeBytes);

  // 2. Maya found black wireless earbud case in Main Library
  const foundEarbudsId = generateId();
  db.prepare(
    `INSERT INTO found_items (
      id, report_code, user_id, category_id, item_name, public_description,
      visible_characteristics, private_sensitive_details, found_location, found_at, possession_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    foundEarbudsId,
    generateReportCode('FND'),
    finder.id,
    getCatId('electronics'),
    'Black Earbud Charging Case',
    'Found a compact matte black wireless earbud charging case on a study table in the library reading room.',
    'Black oval charging case with front green LED dot',
    'Blue astronaut sticker inside lid and engraved initials AS',
    'Main Library Reading Room',
    hoursAgo(5),
    'lost_and_found_desk',
  );
  db.prepare(
    `INSERT INTO item_images (id, item_type, item_id, uploader_id, file_path, original_filename, mime_type, size_bytes)
     VALUES (?, 'found', ?, ?, ?, 'found-earbuds.png', 'image/png', ?)`,
  ).run(generateId(), foundEarbudsId, finder.id, earbudFoundImg.filePath, earbudFoundImg.sizeBytes);

  // 3. Maya also found a brown leather wallet at Student Union
  const foundWalletId = generateId();
  db.prepare(
    `INSERT INTO found_items (
      id, report_code, user_id, category_id, item_name, public_description,
      visible_characteristics, private_sensitive_details, found_location, found_at, possession_status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    foundWalletId,
    generateReportCode('FND'),
    finder.id,
    getCatId('wallets'),
    'Brown Leather Bi-fold Wallet',
    'Brown stitched leather wallet found near the coffee counter at the Student Union.',
    'Brown leather exterior with subtle brass corner trim',
    'Contains Metro Transit Card ending 8841 and a library pass for Aarav Sharma',
    'Student Union Cafeteria',
    hoursAgo(14),
    'turned_in_security',
  );
  db.prepare(
    `INSERT INTO item_images (id, item_type, item_id, uploader_id, file_path, original_filename, mime_type, size_bytes)
     VALUES (?, 'found', ?, ?, ?, 'brown-wallet.png', 'image/png', ?)`,
  ).run(generateId(), foundWalletId, finder.id, walletFoundImg.filePath, walletFoundImg.sizeBytes);

  // 4. Aarav lost navy backpack at Science Block
  const lostBagId = generateId();
  db.prepare(
    `INSERT INTO lost_items (
      id, report_code, user_id, category_id, item_name, public_description,
      identifying_characteristics, private_ownership_clues, last_seen_location, lost_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
  ).run(
    lostBagId,
    generateReportCode('LST'),
    student.id,
    getCatId('bags'),
    'Navy Canvas Laptop Backpack',
    'Navy blue canvas backpack with padded laptop compartment and side water bottle pocket.',
    'Navy fabric with blue zipper pulls',
    'Contains a silver graphing calculator and red spiral notebook in front pocket',
    'Science Block Lecture Hall B',
    hoursAgo(30),
  );
  db.prepare(
    `INSERT INTO item_images (id, item_type, item_id, uploader_id, file_path, original_filename, mime_type, size_bytes)
     VALUES (?, 'lost', ?, ?, ?, 'navy-backpack.png', 'image/png', ?)`,
  ).run(generateId(), lostBagId, student.id, bagLostImg.filePath, bagLostImg.sizeBytes);

  // Run the real 6-agent pipeline on seeded reports!
  await orchestrateNewReportPipeline('lost', lostEarbudsId, 'seed_pipeline');
  await orchestrateNewReportPipeline('found', foundEarbudsId, 'seed_pipeline');
  await orchestrateNewReportPipeline('found', foundWalletId, 'seed_pipeline');
  await orchestrateNewReportPipeline('lost', lostBagId, 'seed_pipeline');
}

// Allow running directly via `npm run seed`
const isDirectRun = process.argv[1] && process.argv[1].includes('seed');
if (isDirectRun) {
  ensureSeedData()
    .then(() => {
      console.log('FINDORA AI seed data initialized successfully.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('Seed failed:', err);
      process.exit(1);
    });
}
