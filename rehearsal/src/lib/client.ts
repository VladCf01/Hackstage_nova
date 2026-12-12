"use client";
import { useCallback, useEffect, useRef, useState } from "react";

export class ApiError extends Error {
  constructor(public code: string, message: string) {
    super(message);
  }
}

/** fetch JSON; throws ApiError for {error:{code,message}} bodies. */
export async function api<T = any>(url: string, method: "GET" | "POST" | "DELETE" = "GET", body?: unknown): Promise<T> { // eslint-disable-line @typescript-eslint/no-explicit-any
  const res = await fetch(url, {
    method,
    cache: "no-store",
    headers: body !== undefined ? { "content-type": "application/json" } : undefined,
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok || json?.error) throw new ApiError(json?.error?.code ?? "HTTP_" + res.status, json?.error?.message ?? res.statusText);
  return json as T;
}

/** Loads on mount, then every `ms`. `reload()` refreshes right now. */
export function usePoll<T>(fn: () => Promise<T>, ms = 3000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState<string | null>(null);
  const fnRef = useRef(fn);
  useEffect(() => {
    fnRef.current = fn;
  });
  const reload = useCallback(async () => {
    try {
      setData(await fnRef.current());
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    const first = setTimeout(reload, 0);
    const id = setInterval(reload, ms);
    return () => {
      clearTimeout(first);
      clearInterval(id);
    };
  }, [reload, ms]);
  return { data, error, reload };
}

export const fmt = (n: number | null | undefined) => (n ?? 0).toLocaleString("en-US");
export const when = (d: string | null | undefined) =>
  d ? new Date(d).toLocaleString("en-GB", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "";
