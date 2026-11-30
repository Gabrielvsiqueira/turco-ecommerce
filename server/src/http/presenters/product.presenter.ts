import type { ProductView } from '../../data/product-data.js';

/** Schema ProductResponse do YAML. */
export type ProductResponse = {
  id: number;
  nome: string;
  descricao: string;
  quantidade: number;
};

/**
 * Mapeia para os nomes do protocolo. "quantidade" é o estoque disponível,
 * já descontadas as reservas ativas (regra 19).
 */
export function presentProduct(product: ProductView): ProductResponse {
  return {
    id: product.id,
    nome: product.name,
    descricao: product.description,
    quantidade: product.available,
  };
}
