import { Prisma } from '@prisma/client';
import { prisma } from '../database/prisma.js';
import type { OrderData, OrderUpdateData, OrderView } from '../data/order-data.js';
import type { AuthContext } from '../data/session-data.js';
import { ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../errors/api-errors.js';
import { activityLog, type Who } from '../logging/activity-log.js';
import { withProductLock } from './product-lock.js';
import { activeAt, clock, expirationOf, truncateToSecond } from './reservation-time.js';
import { reservedQuantity } from './stock.js';

const ESTOQUE_INSUFICIENTE = 'Estoque insuficiente para a quantidade pedida.';
export const RESERVA_NEGADA = 'A reserva não pertence ao usuário autenticado (ou já expirou, ou foi cancelada).';

/** Dados do produto que acompanham a reserva: sempre os atuais (regra 23c). */
const withProduct = {
  product: { select: { id: true, name: true, description: true } },
} satisfies Prisma.OrderInclude;

/**
 * Regras de negócio das reservas de pedido (regras 18 a 23).
 *
 * - Reserva pertence ao USUÁRIO, não à sessão, e nem o ADM vê a de outro.
 * - Reserva expirada ou cancelada não existe para nenhuma rota.
 * - Tudo que confere e altera estoque roda na fila do produto (withProductLock).
 */
export const orderService = {
  /** Reserva ativa do usuário, ou null (não existe, é de outro, expirou ou foi cancelada). */
  findActiveOwned(id: number, userId: number): Promise<OrderView | null> {
    return prisma.order.findFirst({
      where: { id, userId, ...activeAt(clock.now()) },
      include: withProduct,
    });
  },

  /** GET /orders: só as ativas do dono do token, por id crescente (regra 16). */
  listActive(userId: number): Promise<OrderView[]> {
    return prisma.order.findMany({
      where: { userId, ...activeAt(clock.now()) },
      include: withProduct,
      orderBy: { id: 'asc' },
    });
  },

  /** POST /orders: 404 se o produto não existe, 409 se falta estoque (regra 22). */
  async create(data: OrderData, actor: AuthContext): Promise<OrderView> {
    const order = await withProductLock(data.produtoId, async () => {
      const now = clock.now();
      const product = await prisma.product.findUnique({
        where: { id: data.produtoId },
        select: { quantity: true },
      });
      if (product === null) {
        throw new NotFoundError('Produto não encontrado.');
      }

      const available = product.quantity - (await reservedQuantity(data.produtoId, now));
      if (data.quantidade > available) {
        throw new ConflictError(ESTOQUE_INSUFICIENTE);
      }

      const createdAt = truncateToSecond(now);
      try {
        return await prisma.order.create({
          data: {
            userId: actor.userId,
            productId: data.produtoId,
            quantity: data.quantidade,
            createdAt,
            expiresAt: expirationOf(createdAt),
          },
          include: withProduct,
        });
      } catch (error) {
        // O usuário foi removido enquanto esta requisição estava em andamento:
        // a chave estrangeira barra a reserva órfã (regra 23e) e o token já não vale.
        if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2003') {
          throw new UnauthorizedError();
        }
        throw error;
      }
    });

    await activityLog.orderCreated(whoIs(actor), describe(order));
    return order;
  },

  /**
   * PUT e PATCH /orders/{id}. Reduzir devolve a diferença; aumentar exige
   * estoque para a diferença (senão 409 e nada muda). O prazo nunca é renovado.
   *
   * A reserva já foi conferida pelo middleware (403), mas é buscada de novo
   * dentro da fila: pode ter sido cancelada por outra requisição nesse meio-tempo.
   */
  async updateQuantity(order: OrderView, data: OrderUpdateData, actor: AuthContext): Promise<OrderView> {
    const result = await withProductLock(order.product.id, async () => {
      const now = clock.now();
      const current = await prisma.order.findFirst({
        where: { id: order.id, userId: actor.userId, ...activeAt(now) },
        include: { ...withProduct, product: { select: { ...withProduct.product.select, quantity: true } } },
      });
      if (current === null) {
        throw new ForbiddenError(RESERVA_NEGADA);
      }

      const increase = data.quantidade - current.quantity;
      if (increase === 0) {
        return { order: current, changed: false };
      }
      if (increase > 0) {
        const available = current.product.quantity - (await reservedQuantity(current.product.id, now));
        if (increase > available) {
          throw new ConflictError(ESTOQUE_INSUFICIENTE);
        }
      }

      const updated = await prisma.order.update({
        where: { id: current.id },
        data: { quantity: data.quantidade },
        include: withProduct,
      });
      return { order: updated, changed: true };
    });

    if (result.changed) {
      await activityLog.orderUpdated(whoIs(actor), describe(result.order));
    }
    return stripStock(result.order);
  },

  /**
   * DELETE /orders/{id}: apagar a linha devolve o estoque na hora, porque o
   * disponível é calculado. O delete condicional garante que, com vários
   * cancelamentos simultâneos, só um vence; os outros dão 403.
   */
  async cancel(order: OrderView, actor: AuthContext): Promise<void> {
    const deleted = await withProductLock(order.product.id, () =>
      prisma.order.deleteMany({ where: { id: order.id, userId: actor.userId, ...activeAt(clock.now()) } }),
    );
    if (deleted.count === 0) {
      throw new ForbiddenError(RESERVA_NEGADA);
    }

    await activityLog.orderCanceled(whoIs(actor), describe(order));
  },
};

/** Tira o estoque bruto do produto, que nunca sai da camada de serviço. */
function stripStock(order: OrderView & { product: { quantity?: number } }): OrderView {
  const { id, name, description } = order.product;
  return { ...order, product: { id, name, description } };
}

function describe(order: OrderView) {
  return { id: order.id, quantity: order.quantity, productName: order.product.name };
}

function whoIs(auth: AuthContext): Who {
  return { id: auth.userId, name: auth.name, email: auth.email, isAdmin: auth.isAdmin };
}
