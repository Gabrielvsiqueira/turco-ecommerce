/** Entrada de POST /orders, já validada. */
export type OrderData = {
  produtoId: number;
  quantidade: number;
};

/** Entrada de PUT e PATCH /orders/{id}: só a quantidade muda (o produto da reserva é fixo). */
export type OrderUpdateData = {
  quantidade: number;
};

/** Reserva ativa com os dados atuais do produto (regra 23c). */
export type OrderView = {
  id: number;
  userId: number;
  quantity: number;
  createdAt: Date;
  expiresAt: Date;
  product: { id: number; name: string; description: string };
};
