/** Entrada de POST /products e PUT /products/{id}, já validada (nome e descricao já com trim). */
export type ProductData = {
  nome: string;
  descricao: string;
  quantidade: number;
};

/** Entrada de PATCH /products/{id}: só o que foi enviado muda. */
export type ProductPatchData = Partial<ProductData>;

/**
 * Produto como o resto da aplicação enxerga: com o estoque DISPONÍVEL
 * (bruto menos reservas ativas, regra 19), nunca o bruto do banco.
 */
export type ProductView = {
  id: number;
  name: string;
  description: string;
  available: number;
};
