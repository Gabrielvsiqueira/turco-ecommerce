import bcrypt from 'bcryptjs';
import { prisma } from '../database/prisma.js';
import { activityLog } from '../logging/activity-log.js';
import type { AuthContext, CreatedSession, LoginData } from '../data/session-data.js';
import { ForbiddenError, InvalidCredentialsError } from '../errors/api-errors.js';
import { generateToken, hashToken } from './token.js';

/**
 * Regras de negócio de sessão (login/logout).
 * A tabela sessions é a "whitelist" de sessões ativas do protocolo.
 */
export const sessionService = {
  async create(data: LoginData): Promise<CreatedSession> {
    // Regra 8: e-mails são salvos em minúsculo, então basta normalizar a entrada.
    const user = await prisma.user.findUnique({
      where: { email: data.email.toLowerCase() },
    });

    if (user === null || !(await bcrypt.compare(data.senha, user.password))) {
      throw new InvalidCredentialsError();
    }

    // Regra 14: cada login cria uma sessão nova e independente.
    const token = generateToken();
    const session = await prisma.session.create({
      data: { tokenHash: hashToken(token), userId: user.id },
    });

    await activityLog.loggedIn(user, session.id);

    return { id: session.id, token, user };
  },

  /** Sessão ativa dona do token, ou null se o token não está na whitelist. */
  async findByToken(token: string): Promise<AuthContext | null> {
    const session = await prisma.session.findUnique({
      where: { tokenHash: hashToken(token) },
      select: { id: true, user: { select: { id: true, name: true, email: true, isAdmin: true } } },
    });

    return (
      session && {
        sessionId: session.id,
        userId: session.user.id,
        isAdmin: session.user.isAdmin,
        name: session.user.name,
        email: session.user.email,
      }
    );
  },

  /**
   * Logout. Sessão de outro usuário ou inexistente dá 403: uma sessão que não
   * existe também não pertence ao dono do token, e esta rota nunca devolve 404
   * (regra 10, protocolo 1.5.0).
   * O usuário pode encerrar qualquer sessão própria, não só a do token atual.
   * Ser ADM não muda nada aqui: sessão de outra pessoa sempre dá 403.
   */
  async delete(sessionId: string, auth: AuthContext): Promise<void> {
    const session = await prisma.session.findUnique({
      where: { id: sessionId },
      select: { userId: true, user: { select: { id: true, name: true, email: true, isAdmin: true } } },
    });

    if (session === null || session.userId !== auth.userId) {
      throw new ForbiddenError('Esta sessão não pertence ao usuário autenticado.');
    }

    await prisma.session.delete({ where: { id: sessionId } });
    await activityLog.loggedOut(session.user, sessionId);
  },
};
