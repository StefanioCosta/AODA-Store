import { describe, expect, it } from "vitest";
import { deleteProductImage, storagePut } from "./storage";

describe("armazenamento local de uploads", () => {
  it("bloqueia path traversal fora da raiz de uploads", async () => {
    await expect(storagePut("../fora.txt", Buffer.from("x"), "text/plain")).rejects.toThrow(/inválido/i);
    await expect(storagePut("/../../fora.txt", Buffer.from("x"), "text/plain")).rejects.toThrow(/inválido/i);
    await expect(storagePut("products/../../fora.txt", Buffer.from("x"), "text/plain")).rejects.toThrow(/inválido/i);
  });

  it("bloqueia remoção de ficheiros fora da raiz de uploads", async () => {
    await expect(deleteProductImage("../fora.txt")).rejects.toThrow(/inválido/i);
    await expect(deleteProductImage("/uploads/../../fora.txt")).rejects.toThrow(/inválido/i);
  });
});
