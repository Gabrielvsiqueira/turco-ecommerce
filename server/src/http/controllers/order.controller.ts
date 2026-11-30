import type { RequestHandler } from 'express';
import { orderService } from '../../services/order.service.js';
import { presentOrder } from '../presenters/order.presenter.js';
import { parseBody } from '../validation/parse-body.js';
import { orderRequest, orderUpdateRequest } from '../validation/schemas.js';

/**
 * Nas rotas /orders/{id}, quando o controller roda, os middlewares já
 * garantiram token válido, id bem formatado e reserva ativa do dono do token
 * (res.locals.order). Falta só o corpo (400) e o estoque (409, no service).
 */
export const orderController = {
  /** GET /api/v1/orders: só as reservas ativas do dono do token. */
  index: (async (_req, res) => {
    const orders = await orderService.listActive(res.locals.auth.userId);

    res.status(200).json(orders.map((order) => presentOrder(order)));
  }) satisfies RequestHandler,

  /** POST /api/v1/orders (qualquer logado, comum ou ADM). */
  store: (async (req, res) => {
    const data = parseBody(req, orderRequest);
    const order = await orderService.create(data, res.locals.auth);

    // Regra 17: caminho da reserva criada.
    res.location(`/api/v1/orders/${order.id}`).status(201).json(presentOrder(order));
  }) satisfies RequestHandler,

  /** GET /api/v1/orders/{id} */
  show: ((_req, res) => {
    res.status(200).json(presentOrder(res.locals.order));
  }) satisfies RequestHandler,

  /** PUT e PATCH /api/v1/orders/{id}: mesmo corpo e mesmo efeito (nova quantidade). */
  update: (async (req, res) => {
    const data = parseBody(req, orderUpdateRequest);
    const order = await orderService.updateQuantity(res.locals.order, data, res.locals.auth);

    res.status(200).json(presentOrder(order));
  }) satisfies RequestHandler,

  /** DELETE /api/v1/orders/{id}: cancela e devolve o estoque na hora. */
  destroy: (async (_req, res) => {
    await orderService.cancel(res.locals.order, res.locals.auth);

    res.status(204).end();
  }) satisfies RequestHandler,
};
