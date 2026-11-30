import { afterAll, afterEach, beforeEach, vi } from 'vitest';
import { prisma } from '../src/database/prisma.js';

/** Cada teste começa com o banco vazio e o relógio real. */
beforeEach(async () => {
  await prisma.order.deleteMany();
  await prisma.session.deleteMany();
  await prisma.product.deleteMany();
  await prisma.user.deleteMany();
});

afterEach(() => {
  vi.restoreAllMocks();
});

afterAll(async () => {
  await prisma.$disconnect();
});
