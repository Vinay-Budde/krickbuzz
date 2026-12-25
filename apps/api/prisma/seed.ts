import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { PrismaClient } from '@prisma/client';

dotenv.config();

const prisma = new PrismaClient();

async function seed() {
  const adminEmail = (process.env.ADMIN_EMAIL || '').trim().toLowerCase();
  const adminPassword = process.env.ADMIN_PASSWORD || '';
  const adminName = process.env.ADMIN_NAME || 'Krikbuzz Admin';

  if (adminEmail && adminPassword) {
    const adminHash = await bcrypt.hash(adminPassword, 10);
    await prisma.user.upsert({
      where: { email: adminEmail },
      create: {
        name: adminName,
        email: adminEmail,
        passwordHash: adminHash,
        role: 'admin',
      },
      update: {
        role: 'admin',
      },
    });
    console.log(`✅ Seeded admin user: ${adminEmail}`);
  } else {
    console.log('ℹ️ Skipping admin user seed (set ADMIN_EMAIL and ADMIN_PASSWORD in .env to create one).');
  }

  const fanEmail = (process.env.DEMO_FAN_EMAIL || 'fan@example.com').trim().toLowerCase();
  const fanPassword = process.env.DEMO_FAN_PASSWORD || '';
  let demoFan: { id: string } | null = null;

  if (fanPassword) {
    const fanHash = await bcrypt.hash(fanPassword, 10);
    demoFan = await prisma.user.upsert({
      where: { email: fanEmail },
      create: {
        name: 'Demo Fan',
        email: fanEmail,
        passwordHash: fanHash,
        role: 'fan',
      },
      update: {},
    });
    console.log(`✅ Seeded demo fan user: ${fanEmail}`);
  } else {
    demoFan = await prisma.user.findUnique({ where: { email: fanEmail }, select: { id: true } });
    console.log('ℹ️ Skipping demo fan user seed (set DEMO_FAN_PASSWORD in .env to create one).');
  }

  await prisma.match.upsert({
    where: { id: 'demo' },
    create: {
      id: 'demo',
      name: 'Mumbai Titans vs Royal Strikers',
      shortTitle: 'MUM vs RYL',
      venue: 'Wankhede Stadium, Mumbai',
      format: 'T20',
      totalOvers: 20,
      status: 'live',
      currentInnings: 1,
      teamA: 'Mumbai Titans',
      teamB: 'Royal Strikers',
      teamAShort: 'MUM',
      teamBShort: 'RYL',
      battingTeam: 'Mumbai Titans',
      bowlingTeam: 'Royal Strikers',
      tossWinner: 'Mumbai Titans',
      tossDecision: 'bat',
      isSimulatorAuto: true,
    },
    update: {},
  });

  await prisma.match.upsert({
    where: { id: 'southern-derby' },
    create: {
      id: 'southern-derby',
      name: 'Chennai Kings vs Delhi Thunder',
      shortTitle: 'CHE vs DEL',
      venue: 'M. A. Chidambaram Stadium, Chennai',
      format: 'T20',
      totalOvers: 20,
      status: 'scheduled',
      currentInnings: 1,
      teamA: 'Chennai Kings',
      teamB: 'Delhi Thunder',
      teamAShort: 'CHE',
      teamBShort: 'DEL',
      battingTeam: 'Chennai Kings',
      bowlingTeam: 'Delhi Thunder',
      tossWinner: 'Chennai Kings',
      tossDecision: 'bat',
      isSimulatorAuto: false,
    },
    update: {},
  });

  if (demoFan) {
    const existingMsgs = await prisma.chatMessage.count({ where: { matchId: 'demo' } });
    if (existingMsgs === 0) {
      await prisma.chatMessage.create({
        data: {
          matchId: 'demo',
          userId: demoFan.id,
          text: 'Welcome to Krikbuzz Live! Drop your predictions before each over starts.',
        },
      });
    }
  }

  console.log('✅ Seed completed successfully.');
  console.log('   Match: demo (Mumbai Titans vs Royal Strikers)');
}

seed()
  .catch((err) => {
    console.error('❌ Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
