import type { DeepPartial } from '@pcd/protocol';
import { RpcCallError } from '@/lib/rpc';

/** true when the sidecar does not implement the method yet (or there is no sidecar at all). */
export function isUnsupported(error: unknown): boolean {
  return error instanceof RpcCallError && error.code === 'unsupported';
}

export function errorCode(error: unknown): string | undefined {
  return error instanceof RpcCallError ? error.code : undefined;
}

export function errorMessage(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Applies a settings patch: objects merge recursively, arrays and primitives replace. */
export function deepMerge<T>(base: T, patch: DeepPartial<T> | undefined): T {
  if (!isPlainObject(base) || !isPlainObject(patch)) return (patch === undefined ? base : (patch as T));
  const out: Record<string, unknown> = { ...base };
  for (const [key, value] of Object.entries(patch)) {
    if (value === undefined) continue;
    out[key] = isPlainObject(value) && isPlainObject(out[key]) ? deepMerge(out[key], value as never) : value;
  }
  return out as T;
}
