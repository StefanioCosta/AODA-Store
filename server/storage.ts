import fs from "node:fs/promises";
import path from "node:path";

export const UPLOADS_ROOT = path.resolve(process.cwd(), process.env.UPLOADS_DIR || "uploads");

function resolveSafeUploadPath(key: string) {
  const cleanKey = key.replace(/^\/+/, "");
  const target = path.resolve(UPLOADS_ROOT, cleanKey);
  if (!target.startsWith(`${UPLOADS_ROOT}${path.sep}`) && target !== UPLOADS_ROOT) {
    throw new Error("Caminho de ficheiro inválido.");
  }
  return { cleanKey, target };
}

export async function storagePut(key: string, data: Buffer, _contentType: string) {
  const { cleanKey, target } = resolveSafeUploadPath(key);
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(target, data);
  return { key: cleanKey, url: `/uploads/${cleanKey}` };
}

export async function deleteProductImage(key: string) {
  const normalized = key.startsWith("/uploads/") ? key.slice("/uploads/".length) : key;
  const { target } = resolveSafeUploadPath(normalized);
  try {
    await fs.unlink(target);
  } catch (error) {
    if ((error as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw error;
    }
  }
}
