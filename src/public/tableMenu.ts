import type { MenuItemRow } from "../db/menu";
import type { PaymentMethodRow } from "../db/payments";
import type { RestaurantTableRow } from "../db/tables";
import { escapeHtml } from "./privacy";

function safeJsonForScript(obj: unknown): string {
  return JSON.stringify(obj)
    .replace(/</g, "\\u003c")
    .replace(/>/g, "\\u003e")
    .replace(/&/g, "\\u0026");
}

export function renderTableMenuPage(opts: {
  restaurantName: string;
  currency: string;
  table: RestaurantTableRow;
  menuItems: MenuItemRow[];
  paymentMethods: PaymentMethodRow[];
  baseUrl: string;
}): string {
  const grouped = new Map<string, MenuItemRow[]>();
  for (const item of opts.menuItems) {
    const cat = item.category || "Menú";
    const list = grouped.get(cat) ?? [];
    list.push(item);
    grouped.set(cat, list);
  }

  const categories = Array.from(grouped.keys());
  const catTabsHtml = categories
    .map(
      (cat, idx) =>
        `<a href="#cat-${idx}" class="px-3 py-1.5 rounded-full bg-stone-900 border border-stone-800 hover:border-orange-500/60 text-xs font-medium text-stone-200 whitespace-nowrap shrink-0 transition">${escapeHtml(cat)}</a>`,
    )
    .join("");

  const menuSectionsHtml =
    categories.length === 0
      ? `<div class="bg-stone-900 border border-stone-800 rounded-2xl p-8 text-center text-stone-400 text-sm">
          No hay productos disponibles en el menú en este momento.
        </div>`
      : Array.from(grouped.entries())
          .map(
            ([cat, items], idx) => `<section id="cat-${idx}" class="space-y-3 scroll-mt-24">
              <div class="flex items-center justify-between">
                <h2 class="text-sm font-bold uppercase tracking-wider text-orange-400">${escapeHtml(cat)}</h2>
                <span class="text-[11px] text-stone-500 font-mono">${items.length} opción(es)</span>
              </div>
              <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
                ${items
                  .map(
                    (it) => `<div class="bg-stone-900 border border-stone-800 rounded-2xl p-4 flex flex-col justify-between gap-3">
                      <div>
                        <div class="flex items-start justify-between gap-2">
                          <h3 class="font-bold text-sm text-stone-100">${escapeHtml(it.name)}</h3>
                          <span class="font-mono font-bold text-sm text-emerald-400 shrink-0">$${it.price.toLocaleString("es-CO")}</span>
                        </div>
                        ${it.description ? `<p class="text-xs text-stone-400 mt-1 leading-relaxed">${escapeHtml(it.description)}</p>` : ""}
                        ${it.notes ? `<p class="text-[11px] text-amber-400/90 mt-1.5">${escapeHtml(it.notes)}</p>` : ""}
                      </div>
                      <div class="flex items-center justify-between pt-2 border-t border-stone-800/70">
                        <span class="text-[10px] font-mono text-stone-500">${escapeHtml(opts.currency)}</span>
                        <div class="flex items-center gap-2" data-item-controls="${escapeHtml(it.id)}">
                          <button type="button" data-dec="${escapeHtml(it.id)}" class="hidden w-8 h-8 rounded-lg bg-stone-800 hover:bg-stone-700 text-stone-100 font-bold text-sm items-center justify-center cursor-pointer">-</button>
                          <span data-qty="${escapeHtml(it.id)}" class="hidden font-mono text-xs font-bold text-stone-100 min-w-[18px] text-center">0</span>
                          <button type="button" data-inc="${escapeHtml(it.id)}" class="px-3 h-8 rounded-lg bg-orange-500 hover:bg-orange-400 text-stone-950 font-bold text-xs inline-flex items-center gap-1 cursor-pointer transition">+ Agregar</button>
                        </div>
                      </div>
                    </div>`,
                  )
                  .join("")}
              </div>
            </section>`,
          )
          .join("");

  const clientData = {
    tableId: opts.table.id,
    tableName: opts.table.name,
    currency: opts.currency,
    baseUrl: opts.baseUrl,
    items: opts.menuItems.map((m) => ({ id: m.id, name: m.name, price: m.price })),
  };

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <title>${escapeHtml(opts.table.name)} · Carta ${escapeHtml(opts.restaurantName)}</title>
  <link rel="preconnect" href="https://fonts.googleapis.com">
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
  <link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700&display=swap" rel="stylesheet">
  <script src="https://cdn.jsdelivr.net/npm/@tailwindcss/browser@4"></script>
  <style>
    body {
      margin: 0;
      background-color: #0c0a09;
      color: #f5f5f4;
      font-family: 'Plus Jakarta Sans', system-ui, -apple-system, sans-serif;
    }
  </style>
</head>
<body class="bg-stone-950 text-stone-100 min-h-screen pb-28">
  <header class="sticky top-0 z-30 bg-stone-950/95 backdrop-blur border-b border-stone-800 px-4 py-3.5">
    <div class="max-w-3xl mx-auto flex items-center justify-between gap-3">
      <div class="min-w-0">
        <div class="text-[10px] font-mono uppercase tracking-[0.16em] text-orange-400">Carta Digital QR · ${escapeHtml(opts.restaurantName)}</div>
        <h1 class="text-lg font-bold text-stone-100 truncate">${escapeHtml(opts.table.name)} <span class="text-xs font-normal text-stone-400">· ${escapeHtml(opts.table.zone)}</span></h1>
      </div>
      <span class="px-2.5 py-1 rounded-full bg-emerald-500/15 border border-emerald-500/40 text-emerald-300 text-[11px] font-semibold shrink-0">Cocina Local</span>
    </div>
    ${categories.length > 0 ? `<div class="max-w-3xl mx-auto mt-3 flex gap-2 overflow-x-auto pb-1">${catTabsHtml}</div>` : ""}
  </header>

  <main class="max-w-3xl mx-auto px-4 py-5 space-y-7">
    <div id="menu-sections" class="space-y-7">
      ${menuSectionsHtml}
    </div>

    <!-- Order Checkout Section -->
    <section id="checkout-panel" class="hidden bg-stone-900 border border-stone-800 rounded-2xl p-5 space-y-4">
      <div class="flex items-center justify-between">
        <h2 class="text-base font-bold text-stone-100">Tu Comanda · ${escapeHtml(opts.table.name)}</h2>
        <button type="button" id="clear-cart-btn" class="text-xs text-stone-400 hover:text-rose-400 cursor-pointer">Vaciar</button>
      </div>

      <div id="cart-items-list" class="divide-y divide-stone-800"></div>

      <div class="grid grid-cols-2 gap-2 pt-2">
        <button type="button" data-delivery="mesa" class="delivery-opt py-2.5 px-3 rounded-xl border text-xs font-bold bg-orange-500/15 border-orange-500 text-orange-300 cursor-pointer">🍽️ Consumir en Mesa</button>
        <button type="button" data-delivery="recoger" class="delivery-opt py-2.5 px-3 rounded-xl border text-xs font-bold bg-stone-950 border-stone-800 text-stone-400 cursor-pointer">🛍️ Para Llevar</button>
      </div>

      <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div>
          <label class="text-[11px] text-stone-400 block mb-1">Tu nombre (opcional)</label>
          <input id="cust-name" type="text" placeholder="Ej. Laura" class="w-full h-10 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100" />
        </div>
        <div>
          <label class="text-[11px] text-stone-400 block mb-1">Celular / WhatsApp (opcional)</label>
          <input id="cust-phone" type="tel" placeholder="Ej. 3001234567" class="w-full h-10 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100" />
        </div>
      </div>

      <div>
        <label class="text-[11px] text-stone-400 block mb-1">Observaciones para cocina (opcional)</label>
        <input id="order-notes" type="text" placeholder="Ej. Sin cebolla, hamburguesa bien asada..." class="w-full h-10 px-3 rounded-xl bg-stone-950 border border-stone-700 text-xs text-stone-100" />
      </div>

      <div id="order-error" class="hidden p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs text-rose-200"></div>

      <div class="flex items-center justify-between pt-2 border-t border-stone-800">
        <div>
          <div class="text-[11px] text-stone-400">Total a pagar</div>
          <div id="checkout-total" class="text-xl font-mono font-bold text-emerald-400">$0</div>
        </div>
        <button type="button" id="submit-order-btn" class="h-11 px-5 rounded-xl bg-orange-500 hover:bg-orange-400 text-stone-950 font-bold text-xs uppercase tracking-wider cursor-pointer transition">
          Enviar Pedido a Cocina del Local
        </button>
      </div>
    </section>

    <!-- Receipt Panel -->
    <section id="receipt-panel" class="hidden bg-emerald-950/30 border border-emerald-500/40 rounded-2xl p-6 space-y-4">
      <div class="flex items-center justify-between gap-2 flex-wrap">
        <div>
          <span class="text-[10px] font-mono uppercase tracking-wider text-emerald-400">Pedido recibido en cocina</span>
          <h2 class="text-xl font-bold text-stone-100 mt-0.5">Comanda #<span id="rcpt-id"></span> · ${escapeHtml(opts.table.name)}</h2>
        </div>
        <span class="px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-300 text-xs font-bold">En preparación</span>
      </div>
      <div id="rcpt-items" class="space-y-1.5 text-xs text-stone-200 bg-stone-950/60 rounded-xl p-4 border border-stone-800"></div>
      <div class="flex items-center justify-between text-base font-bold">
        <span class="text-stone-300">Total confirmado</span>
        <span id="rcpt-total" class="font-mono text-emerald-400"></span>
      </div>
      <div id="rcpt-payments" class="space-y-2 pt-2 border-t border-stone-800"></div>
      <button type="button" id="new-order-btn" class="w-full h-10 rounded-xl bg-stone-800 hover:bg-stone-700 text-stone-100 text-xs font-bold cursor-pointer">
        Hacer otro pedido en esta mesa
      </button>
    </section>
  </main>

  <!-- Sticky Bottom Cart Bar -->
  <div id="sticky-bar" class="hidden fixed bottom-0 inset-x-0 z-40 bg-stone-900/95 backdrop-blur border-t border-stone-800 px-4 py-3">
    <div class="max-w-3xl mx-auto flex items-center justify-between gap-3">
      <div>
        <div class="text-xs text-stone-400"><span id="bar-count">0</span> producto(s) seleccionados</div>
        <div id="bar-total" class="text-base font-mono font-bold text-emerald-400">$0</div>
      </div>
      <a href="#checkout-panel" class="px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-400 text-stone-950 font-bold text-xs uppercase tracking-wider">Ver Comanda ↓</a>
    </div>
  </div>

  <script>
    (function () {
      const DATA = ${safeJsonForScript(clientData)};
      const itemMap = new Map(DATA.items.map((i) => [i.id, i]));
      const cart = new Map(); // id -> { qty, notes }
      let deliveryType = "mesa";

      function fmt(n) {
        return "$" + Math.round(Number(n || 0)).toLocaleString("es-CO") + " " + DATA.currency;
      }

      function esc(s) {
        return String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
      }

      function syncUi() {
        let totalQty = 0;
        let totalAmount = 0;

        DATA.items.forEach((it) => {
          const entry = cart.get(it.id);
          const q = entry ? entry.qty : 0;
          totalQty += q;
          totalAmount += q * it.price;

          const decBtn = document.querySelector('[data-dec="' + it.id + '"]');
          const qtySpan = document.querySelector('[data-qty="' + it.id + '"]');
          const incBtn = document.querySelector('[data-inc="' + it.id + '"]');
          if (decBtn && qtySpan && incBtn) {
            if (q > 0) {
              decBtn.classList.remove("hidden");
              decBtn.classList.add("inline-flex");
              qtySpan.classList.remove("hidden");
              qtySpan.textContent = String(q);
              incBtn.textContent = "+";
            } else {
              decBtn.classList.add("hidden");
              decBtn.classList.remove("inline-flex");
              qtySpan.classList.add("hidden");
              incBtn.textContent = "+ Agregar";
            }
          }
        });

        const bar = document.getElementById("sticky-bar");
        const panel = document.getElementById("checkout-panel");
        const listEl = document.getElementById("cart-items-list");
        const barCount = document.getElementById("bar-count");
        const barTotal = document.getElementById("bar-total");
        const chkTotal = document.getElementById("checkout-total");

        if (totalQty > 0) {
          bar.classList.remove("hidden");
          panel.classList.remove("hidden");
        } else {
          bar.classList.add("hidden");
          panel.classList.add("hidden");
        }
        if (barCount) barCount.textContent = String(totalQty);
        if (barTotal) barTotal.textContent = fmt(totalAmount);
        if (chkTotal) chkTotal.textContent = fmt(totalAmount);

        if (listEl) {
          listEl.innerHTML = Array.from(cart.entries())
            .map(([id, entry]) => {
              const it = itemMap.get(id);
              if (!it) return "";
              return '<div class="py-3 space-y-2">' +
                '<div class="flex items-center justify-between gap-2">' +
                  '<div class="min-w-0">' +
                    '<div class="text-xs font-bold text-stone-100">' + entry.qty + 'x ' + esc(it.name) + '</div>' +
                    '<div class="text-[11px] font-mono text-emerald-400">' + fmt(entry.qty * it.price) + '</div>' +
                  '</div>' +
                  '<div class="flex items-center gap-1.5">' +
                    '<button type="button" data-cart-dec="' + esc(id) + '" class="w-7 h-7 rounded bg-stone-800 text-stone-200 font-bold text-xs cursor-pointer">-</button>' +
                    '<span class="text-xs font-mono w-5 text-center">' + entry.qty + '</span>' +
                    '<button type="button" data-cart-inc="' + esc(id) + '" class="w-7 h-7 rounded bg-stone-800 text-stone-200 font-bold text-xs cursor-pointer">+</button>' +
                  '</div>' +
                '</div>' +
                '<input type="text" data-cart-note="' + esc(id) + '" value="' + esc(entry.notes || "") + '" placeholder="Nota del plato (ej. sin salsa)" class="w-full h-8 px-2.5 rounded-lg bg-stone-950 border border-stone-800 text-[11px] text-stone-200" />' +
              '</div>';
            })
            .join("");

          listEl.querySelectorAll("[data-cart-inc]").forEach((b) => {
            b.addEventListener("click", () => changeQty(b.getAttribute("data-cart-inc"), 1));
          });
          listEl.querySelectorAll("[data-cart-dec]").forEach((b) => {
            b.addEventListener("click", () => changeQty(b.getAttribute("data-cart-dec"), -1));
          });
          listEl.querySelectorAll("[data-cart-note]").forEach((inp) => {
            inp.addEventListener("input", () => {
              const id = inp.getAttribute("data-cart-note");
              const cur = cart.get(id);
              if (cur) cur.notes = inp.value;
            });
          });
        }
      }

      function changeQty(id, delta) {
        const cur = cart.get(id) || { qty: 0, notes: "" };
        const next = cur.qty + delta;
        if (next <= 0) cart.delete(id);
        else cart.set(id, { qty: Math.min(50, next), notes: cur.notes });
        syncUi();
      }

      document.querySelectorAll("[data-inc]").forEach((b) => {
        b.addEventListener("click", () => changeQty(b.getAttribute("data-inc"), 1));
      });
      document.querySelectorAll("[data-dec]").forEach((b) => {
        b.addEventListener("click", () => changeQty(b.getAttribute("data-dec"), -1));
      });

      document.querySelectorAll(".delivery-opt").forEach((b) => {
        b.addEventListener("click", () => {
          deliveryType = b.getAttribute("data-delivery") || "mesa";
          document.querySelectorAll(".delivery-opt").forEach((btn) => {
            const active = btn.getAttribute("data-delivery") === deliveryType;
            btn.className = "delivery-opt py-2.5 px-3 rounded-xl border text-xs font-bold cursor-pointer " +
              (active
                ? "bg-orange-500/15 border-orange-500 text-orange-300"
                : "bg-stone-950 border-stone-800 text-stone-400");
          });
        });
      });

      const clearBtn = document.getElementById("clear-cart-btn");
      if (clearBtn) {
        clearBtn.addEventListener("click", () => {
          cart.clear();
          syncUi();
        });
      }

      const submitBtn = document.getElementById("submit-order-btn");
      const errBox = document.getElementById("order-error");
      if (submitBtn) {
        submitBtn.addEventListener("click", async () => {
          if (cart.size === 0) return;
          submitBtn.disabled = true;
          submitBtn.textContent = "Enviando a cocina...";
          errBox.classList.add("hidden");

          const items = Array.from(cart.entries()).map(([id, entry]) => {
            const it = itemMap.get(id);
            return {
              producto: it ? it.name : id,
              cantidad: entry.qty,
              notas: entry.notes || undefined,
            };
          });

          try {
            const res = await fetch("/mesa/" + encodeURIComponent(DATA.tableId) + "/order", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                customerName: (document.getElementById("cust-name") || {}).value || "",
                customerPhone: (document.getElementById("cust-phone") || {}).value || "",
                deliveryType: deliveryType,
                notes: (document.getElementById("order-notes") || {}).value || "",
                items: items,
              }),
            });
            const json = await res.json();
            if (!res.ok || !json.ok) {
              throw new Error(json.error || "No se pudo registrar el pedido.");
            }

            cart.clear();
            syncUi();
            document.getElementById("menu-sections").classList.add("hidden");
            const rcpt = document.getElementById("receipt-panel");
            rcpt.classList.remove("hidden");
            document.getElementById("rcpt-id").textContent = json.shortId;
            document.getElementById("rcpt-total").textContent = fmt(json.total);
            document.getElementById("rcpt-items").innerHTML = (json.items || [])
              .map((x) => '<div class="flex justify-between"><span>' + x.cantidad + 'x ' + esc(x.producto) + '</span><span class="font-mono">' + fmt(x.subtotal) + '</span></div>')
              .join("");

            const payBox = document.getElementById("rcpt-payments");
            if (json.paymentLinks && json.paymentLinks.length > 0) {
              payBox.innerHTML = '<div class="text-[11px] font-bold uppercase tracking-wider text-stone-400">Medios de pago digitales</div>' +
                '<div class="flex flex-wrap gap-2">' +
                json.paymentLinks.map((p) => '<a href="' + esc(p.url) + '" target="_blank" class="px-3 py-1.5 rounded-lg bg-stone-900 border border-stone-700 hover:border-orange-500 text-xs font-semibold text-stone-100">' + esc(p.name) + ' ↗</a>').join("") +
                '</div>';
            } else {
              payBox.innerHTML = '<div class="text-xs text-stone-400">Puedes pagar en caja o al mesero cuando recibas tu orden.</div>';
            }
            window.scrollTo({ top: 0, behavior: "smooth" });
          } catch (e) {
            errBox.textContent = e && e.message ? e.message : "Error enviando el pedido.";
            errBox.classList.remove("hidden");
          } finally {
            submitBtn.disabled = false;
            submitBtn.textContent = "Enviar Pedido a Cocina del Local";
          }
        });
      }

      const newOrderBtn = document.getElementById("new-order-btn");
      if (newOrderBtn) {
        newOrderBtn.addEventListener("click", () => {
          document.getElementById("receipt-panel").classList.add("hidden");
          document.getElementById("menu-sections").classList.remove("hidden");
        });
      }
    })();
  </script>
</body>
</html>`;
}
