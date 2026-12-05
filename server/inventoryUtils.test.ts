import { describe, expect, it } from "vitest";
import { aggregateRequestedQuantities, assertSelectionAvailable, isLowStock } from "./inventoryUtils";

describe("inventory utilities", () => {
  it("combina linhas do mesmo produto antes de reservar stock", () => {
    expect(aggregateRequestedQuantities([{ externalId: "tee", quantity: 1 }, { externalId: "tee", quantity: 2 }, { externalId: "polo", quantity: 1 }])).toEqual([{ externalId: "tee", quantity: 3 }, { externalId: "polo", quantity: 1 }]);
  });

  it("identifica o nível de stock igual ou abaixo do limiar", () => {
    expect(isLowStock({ externalId: "tee", stock: 5, lowStockThreshold: 5 })).toBe(true);
    expect(isLowStock({ externalId: "tee", stock: 6, lowStockThreshold: 5 })).toBe(false);
  });

  it("aceita cor e tamanho existentes sem distinguir maiúsculas", () => {
    expect(() =>
      assertSelectionAvailable(
        { externalId: "tee", selectedColor: "marfim", selectedSize: "m" },
        { name: "T-shirt Bantu", colors: ["Marfim", "Carvão"], sizes: ["S", "M", "L"] },
      ),
    ).not.toThrow();
  });

  it("rejeita cor que não pertence ao produto", () => {
    expect(() =>
      assertSelectionAvailable(
        { externalId: "tee", selectedColor: "Azul", selectedSize: "M" },
        { name: "T-shirt Bantu", colors: ["Marfim"], sizes: ["S", "M", "L"] },
      ),
    ).toThrow("cor selecionada");
  });

  it("rejeita tamanho que não pertence ao produto", () => {
    expect(() =>
      assertSelectionAvailable(
        { externalId: "tee", selectedColor: "Marfim", selectedSize: "XXL" },
        { name: "T-shirt Bantu", colors: ["Marfim"], sizes: ["S", "M", "L"] },
      ),
    ).toThrow("tamanho selecionado");
  });
});
