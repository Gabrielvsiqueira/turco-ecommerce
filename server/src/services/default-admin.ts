import { Prisma } from '@prisma/client';
import bcrypt from 'bcryptjs';
import { prisma } from '../database/prisma.js';
import { activityLog } from '../logging/activity-log.js';

/**
 * ADM padrão do protocolo (seção "ADM padrão" do README, versão 1.5.0):
 * as mesmas credenciais em todos os servidores, para qualquer cliente
 * conseguir usar as telas de administração em qualquer servidor.
 */
export const DEFAULT_ADMIN = {
  nome: 'Admin',
  email: 'adm@teste.com',
  senha: 'admin123',
} as const;

/**
 * Roda a cada inicialização do servidor. Se não existe usuário com o e-mail
 * padrão, cria o ADM; se existe, não altera nada (nem nome, nem senha, nem
 * papel). É o único jeito de surgir um ADM: nenhuma rota cria ou promove.
 *
 * Devolve true se criou.
 */
export async function ensureDefaultAdmin(): Promise<boolean> {
  // Regra 8: e-mails ficam salvos em minúsculo, então a busca já ignora caixa.
  const existing = await prisma.user.findUnique({
    where: { email: DEFAULT_ADMIN.email },
    select: { id: true },
  });
  if (existing !== null) {
    return false;
  }

  try {
    await prisma.user.create({
      data: {
        name: DEFAULT_ADMIN.nome,
        email: DEFAULT_ADMIN.email,
        password: await bcrypt.hash(DEFAULT_ADMIN.senha, 10),
        isAdmin: true,
      },
    });
  } catch (error) {
    // Alguém cadastrou o e-mail entre a busca e a criação: já existe, nada a fazer.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return false;
    }
    throw error;
  }

  await activityLog.defaultAdminCreated(DEFAULT_ADMIN.email);
  return true;
}
