/** Posts JSON to an auth endpoint and reads the API envelope (API §3.2, §5). */
export interface AuthFailure {
  message: string;
  fields: Record<string, string>;
}

export type AuthResponse<T> = { ok: true; data: T } | ({ ok: false } & AuthFailure);

const NETWORK_ERROR = "Couldn't reach PLOS. Check your connection and try again.";

export async function postAuth<T>(url: string, body: unknown): Promise<AuthResponse<T>> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    return { ok: false, message: NETWORK_ERROR, fields: {} };
  }
  const json = (await res.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error?: { message?: string; fields?: Record<string, string> } }
    | null;
  if (json?.ok) return { ok: true, data: json.data };
  return {
    ok: false,
    message: json?.error?.message ?? "Something went wrong. Try again.",
    fields: json?.error?.fields ?? {},
  };
}
