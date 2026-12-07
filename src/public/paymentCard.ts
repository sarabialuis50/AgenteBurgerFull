import type { PaymentMethodRow } from "../db/payments";
import { escapeHtml } from "./privacy";

export function renderPaymentCardPage(opts: {
  restaurantName: string;
  method: PaymentMethodRow;
  total?: number;
  pedidoId?: string;
  currency: string;
  baseUrl: string;
  preview?: boolean;
}): string {
  const { method, restaurantName, total, pedidoId, currency, baseUrl, preview } = opts;
  const accent = method.accent_color || "#ea580c";
  const hasQr = Boolean(method.qr_data_url);
  const qrUrl = `${baseUrl.replace(/\/$/, "")}/pagos/${encodeURIComponent(method.slug)}/qr`;
  const inactiveBanner =
    method.enabled === 0 && !preview
      ? `<div class="warn">Este medio de pago se encuentra temporalmente desactivado. Confirma con el restaurante antes de transferir.</div>`
      : method.enabled === 0 && preview
        ? `<div class="warn">Vista previa (este medio aún está marcado como Inactivo en el panel).</div>`
        : "";

  const totalBlock =
    total && Number.isFinite(total) && total > 0
      ? `<div class="amount-box">
           <div class="label">Total a pagar${pedidoId ? ` · Pedido #${escapeHtml(pedidoId.slice(0, 8))}` : ""}</div>
           <div class="amount">$${Math.round(total).toLocaleString("es-CO")} ${escapeHtml(currency)}</div>
         </div>`
      : "";

  const isCash = method.slug.toLowerCase() === "efectivo";

  const accountBlock = isCash
    ? `<div class="account-box">
         <div class="label">${escapeHtml(method.account_label || "Modalidad")}</div>
         <div class="acc-number" style="font-size:18px; margin-bottom:4px;">${escapeHtml(method.account_number || "Contra entrega o en caja")}</div>
       </div>`
    : method.account_number
      ? `<div class="account-box">
           <div class="label">${escapeHtml(method.account_label || "Número / Cuenta")}</div>
           <div id="accNumber" class="acc-number">${escapeHtml(method.account_number)}</div>
           <button type="button" id="copyBtn" class="copy-btn" onclick="copyAccount()">Copiar número / cuenta</button>
         </div>`
      : `<div class="account-box"><div class="muted">Número o cuenta aún no configurado.</div></div>`;

  const qrBlock = hasQr
    ? `<div class="qr-box">
         <div class="label">Escanea el código QR</div>
         <img src="${escapeHtml(qrUrl)}" alt="QR ${escapeHtml(method.name)}" class="qr-img" />
         <a href="${escapeHtml(qrUrl)}" download="qr-${escapeHtml(method.slug)}.png" class="dl-link">Descargar imagen QR</a>
       </div>`
    : "";

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>Pago con ${escapeHtml(method.name)} · ${escapeHtml(restaurantName)}</title>
  <style>
    * { box-sizing: border-box; }
    body { margin: 0; font-family: system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif; background: #0c0a09; color: #f5f5f4; min-height: 100vh; display: flex; align-items: center; justify-content: center; padding: 20px; }
    .card { width: 100%; max-width: 420px; background: #1c1917; border: 1px solid #292524; border-top: 5px solid ${escapeHtml(accent)}; border-radius: 18px; padding: 24px; box-shadow: 0 20px 50px rgba(0,0,0,.45); }
    .rest { font-size: 12px; text-transform: uppercase; letter-spacing: .08em; color: #a8a29e; font-weight: 600; }
    h1 { margin: 6px 0 2px; font-size: 24px; }
    .holder { font-size: 13px; color: #d6d3d1; margin-bottom: 16px; }
    .warn { background: rgba(245, 158, 11, .14); border: 1px solid rgba(245, 158, 11, .4); color: #fde68a; padding: 10px 12px; border-radius: 10px; font-size: 12.5px; margin-bottom: 14px; }
    .label { font-size: 11px; text-transform: uppercase; letter-spacing: .06em; color: #a8a29e; margin-bottom: 6px; }
    .amount-box { background: #141210; border: 1px solid #292524; border-radius: 12px; padding: 12px 14px; margin-bottom: 14px; text-align: center; }
    .amount { font-size: 26px; font-weight: 800; color: #fb923c; }
    .account-box { background: #141210; border: 1px solid #292524; border-radius: 12px; padding: 16px; text-align: center; margin-bottom: 14px; }
    .acc-number { font-size: 22px; font-weight: 700; font-family: ui-monospace, SFMono-Regular, Menlo, monospace; word-break: break-all; color: #fff; margin: 6px 0 12px; }
    .copy-btn { width: 100%; background: ${escapeHtml(accent)}; color: #fff; border: none; border-radius: 10px; padding: 11px 16px; font-size: 14px; font-weight: 700; cursor: pointer; }
    .copy-btn:active { opacity: .9; }
    .qr-box { background: #fff; color: #1c1917; border-radius: 14px; padding: 16px; text-align: center; margin-bottom: 14px; }
    .qr-box .label { color: #57534e; }
    .qr-img { width: 220px; max-width: 100%; height: auto; display: block; margin: 8px auto 10px; border-radius: 8px; }
    .dl-link { font-size: 12px; color: #ea580c; font-weight: 600; text-decoration: none; }
    .inst { font-size: 13px; color: #d6d3d1; line-height: 1.5; background: rgba(255,255,255,.03); border-radius: 10px; padding: 11px 13px; }
    .muted { color: #a8a29e; font-size: 13px; }
  </style>
</head>
<body>
  <div class="card">
    <div class="rest">${escapeHtml(restaurantName)}</div>
    <h1>Pagar con ${escapeHtml(method.name)}</h1>
    ${
      method.holder_name
        ? `<div class="holder">${isCash ? "Aplica en" : "Titular"}: <strong>${escapeHtml(method.holder_name)}</strong></div>`
        : '<div class="holder"></div>'
    }
    ${inactiveBanner}
    ${totalBlock}
    ${accountBlock}
    ${qrBlock}
    ${method.instructions ? `<div class="inst">${escapeHtml(method.instructions)}</div>` : ""}
  </div>
  <script>
    async function copyAccount() {
      var el = document.getElementById("accNumber");
      var btn = document.getElementById("copyBtn");
      if (!el || !btn) return;
      try {
        await navigator.clipboard.writeText(el.textContent.trim());
        var prev = btn.textContent;
        btn.textContent = "¡Copiado!";
        setTimeout(function(){ btn.textContent = prev; }, 1600);
      } catch (e) {}
    }
  </script>
</body>
</html>`;
}
