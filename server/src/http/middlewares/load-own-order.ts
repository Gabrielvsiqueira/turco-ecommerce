import type { RequestHandler } from 'express';
import { ForbiddenError } from '../../errors/api-errors.js';
import { orderService, RESERVA_NEGADA } from '../../services/order.service.js';

/**
 * Passo 403 da regra 22, nas rotas /orders/{id}.
 *
 * Diferente de /users/{id}, aqui o dono só se descobre indo ao banco, e o
 * protocolo junta tudo num 403 só: reserva de outro usuário, inexistente,
 * expirada ou cancelada. Ser ADM não muda nada (regra 21). Nunca há 404.
 */
export const loadOwnOrder: RequestHandler = async (_req, res, next) => {
  const order = await orderService.findActiveOwned(res.locals.targetId, res.locals.auth.userId);
  if (order === null) {
    throw new ForbiddenError(RESERVA_NEGADA);
  }

  res.locals.order = order;
  next();
};
