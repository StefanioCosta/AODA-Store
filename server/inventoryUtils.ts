export type RequestedInventoryLine = { externalId: string; quantity: number };
export type InventoryLevel = { externalId: string; stock: number; lowStockThreshold: number };

export function aggregateRequestedQuantities(lines: RequestedInventoryLine[]) {
  const totals = new Map<string, number>();
  for (const line of lines) totals.set(line.externalId, (totals.get(line.externalId) || 0) + line.quantity);
  return Array.from(totals, ([externalId, quantity]) => ({ externalId, quantity }));
}

export function isLowStock(item: InventoryLevel) {
  return item.stock <= item.lowStockThreshold;
}

export type SelectionLine = { externalId: string; selectedSize: string; selectedColor: string };
export type SelectionProduct = { name: string; colors: string[]; sizes: string[] };

function optionMatches(options: string[], selected: string) {
  const target = selected.trim().toLowerCase();
  return options.some((option) => option.trim().toLowerCase() === target);
}

/**
 * Garante que a cor e o tamanho pedidos pertencem às opções reais do produto.
 * Lança com mensagens estáveis para o router traduzir em erros de negócio.
 */
export function assertSelectionAvailable(line: SelectionLine, product: SelectionProduct) {
  if (!optionMatches(product.colors, line.selectedColor)) {
    throw new Error(`A peça ${product.name} não está disponível na cor selecionada.`);
  }
  if (!optionMatches(product.sizes, line.selectedSize)) {
    throw new Error(`A peça ${product.name} não está disponível no tamanho selecionado.`);
  }
}
