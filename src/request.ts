interface HasHeaders {
  req: {
    header: (name: string) => string | undefined;
  };
}

/** IP del cliente detrás de Cloudflare/proxy; "local" en desarrollo. */
export function getClientIp(c: HasHeaders): string {
  const value =
    c.req.header("CF-Connecting-IP") ??
    c.req.header("X-Forwarded-For") ??
    "";
  return value.split(",")[0]?.trim() || "local";
}
