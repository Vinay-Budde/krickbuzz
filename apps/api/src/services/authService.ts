import bcrypt from 'bcryptjs';
import { prisma } from '../config/prisma.js';
import { env } from '../config/env.js';
import { signToken } from '../middleware/auth.js';
import type { AuthUser, UserRole } from '../types/index.js';
import { AppError } from '../utils/errors.js';

const BCRYPT_ROUNDS = 10;

function toAuthUser(user: { id: string; name: string; email: string; role: string }): AuthUser {
  return {
    id: user.id,
    name: user.name,
    email: user.email,
    role: user.role as UserRole,
  };
}

export async function signup(input: {
  name: string;
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const email = input.email.trim().toLowerCase();
  const name = input.name.trim();

  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    throw new AppError(409, 'An account with this email already exists', 'EMAIL_EXISTS');
  }

  const passwordHash = await bcrypt.hash(input.password, BCRYPT_ROUNDS);

  // SECURITY: Always assign role = 'fan' regardless of any extra fields sent by client
  const created = await prisma.user.create({
    data: {
      name,
      email,
      passwordHash,
      role: 'fan',
    },
    select: { id: true, name: true, email: true, role: true },
  });

  const user = toAuthUser(created);
  const token = signToken(user);
  return { token, user };
}

export async function login(input: {
  email: string;
  password: string;
}): Promise<{ token: string; user: AuthUser }> {
  const email = input.email.trim().toLowerCase();

  const found = await prisma.user.findUnique({ where: { email } });
  if (!found) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const valid = await bcrypt.compare(input.password, found.passwordHash);
  if (!valid) {
    throw new AppError(401, 'Invalid email or password', 'INVALID_CREDENTIALS');
  }

  const user = toAuthUser(found);
  const token = signToken(user);
  return { token, user };
}

export async function getUserById(userId: string): Promise<AuthUser> {
  const found = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, name: true, email: true, role: true },
  });
  if (!found) {
    throw new AppError(404, 'User not found', 'USER_NOT_FOUND');
  }
  return toAuthUser(found);
}

export async function bootstrapAdminUser(): Promise<void> {
  if (!env.ADMIN_EMAIL || !env.ADMIN_PASSWORD) {
    console.log('ℹ️ Skipping admin bootstrap (ADMIN_EMAIL / ADMIN_PASSWORD not set).');
    return;
  }
  const email = env.ADMIN_EMAIL.trim().toLowerCase();
  const existing = await prisma.user.findUnique({ where: { email } });
  if (existing) {
    if (existing.role !== 'admin') {
      await prisma.user.update({
        where: { id: existing.id },
        data: { role: 'admin' },
      });
    }
    return;
  }

  const passwordHash = await bcrypt.hash(env.ADMIN_PASSWORD, BCRYPT_ROUNDS);
  await prisma.user.create({
    data: {
      name: env.ADMIN_NAME,
      email,
      passwordHash,
      role: 'admin',
    },
  });
  console.log(`✅ Bootstrapped admin user: ${email}`);
}
