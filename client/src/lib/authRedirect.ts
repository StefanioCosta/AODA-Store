import { TRPCClientError } from "@trpc/client";
import { UNAUTHED_ERR_MSG } from "@shared/const";

const PUBLIC_PATHS = new Set([
  "/",
  "/login",
  "/shop",
  "/story",
  "/contact",
  "/cart",
  "/casacos",
  "/casaco",
  "/objetos",
  "/objeto",
]);

export function normalizePath(pathname: string) {
  return pathname.split("?")[0].split("#")[0].toLowerCase();
}

export function isPublicPath(pathname: string) {
  const normalizedPath = normalizePath(pathname);
  return normalizedPath === "/login" || PUBLIC_PATHS.has(normalizedPath);
}

export function getSafeReturnTo(value: string | null | undefined) {
  if (!value || !value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return null;
  if (value.startsWith("/login")) return null;
  return value;
}

export function loginPathFor(pathname = typeof window !== "undefined" ? window.location.pathname : "/", search = typeof window !== "undefined" ? window.location.search : "") {
  const returnTo = getSafeReturnTo(`${pathname}${search}`);
  return returnTo ? `/login?next=${encodeURIComponent(returnTo)}` : "/login";
}

export function shouldRedirectToLogin(
  error: unknown,
  pathname = typeof window !== "undefined" ? window.location.pathname : "/",
) {
  if (!(error instanceof TRPCClientError)) return false;
  if (isPublicPath(pathname)) return false;
  return error.message === UNAUTHED_ERR_MSG;
}
