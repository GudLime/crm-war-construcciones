/**
 * Self-test E2E — v19 (tanda del 21/12): guion tests/e2e/us-v19.md.
 *
 * 1. La IA contesta → el chat queda leído (sin globito).
 * 2. La IA deriva → el globito dice DERIVADO hasta que contesta una persona.
 * 3. Un adjunto sale de la barra al tocar enviar: burbuja con relojito y
 *    anillo de progreso en el botón; después, el mensaje real.
 * 4. Un link interno a la Bandeja quita los filtros guardados.
 * 5. «Ir al chat» gris en el panel de una oportunidad sin chat.
 * 6. Crear un contacto desde la oportunidad nueva (ventana encima).
 * 7. Asignaciones: «Ver chat» despliega los mensajes (se piden al desplegar).
 * 8. Tareas: filtro por tipo.
 *
 * Requiere la app viva con WA_MOCK_ENABLED=true, META_GRAPH_BASE_URL → wa-mock
 * y BOT_API_KEY. Uso: node --env-file=<env> scripts/e2e-v19.mjs
 * (PLAYWRIGHT_CHROME=/ruta/a/chrome si no hay Chromium de Playwright).
 */
import { mkdirSync } from "node:fs";
import { chromium } from "playwright";

const BASE = process.env.APP_BASE_URL ?? "http://localhost:3000";
const BOT_KEY = process.env.BOT_API_KEY;
const EMAIL = process.env.E2E_EMAIL ?? "e2e-v19@vocero.test";
const PASSWORD = process.env.E2E_PASSWORD ?? "password-e2e-v19";
const S = Date.now().toString(36);
const PN = `PN-V19-${S}`;

let failures = 0;
let checks = 0;
function ok(name, cond, extra = "") {
  checks++;
  if (cond) console.log(`  OK  ${name}`);
  else {
    failures++;
    console.log(`  FALLA  ${name}${extra ? ` — ${extra}` : ""}`);
  }
}
const espera = (ms) => new Promise((r) => setTimeout(r, ms));
async function hasta(fn, ms = 15000) {
  const fin = Date.now() + ms;
  for (;;) {
    const v = await fn().catch(() => null);
    if (v || Date.now() > fin) return v;
    await espera(250);
  }
}

mkdirSync(".tmp", { recursive: true });
const browser = await chromium.launch(
  process.env.PLAYWRIGHT_CHROME ? { executablePath: process.env.PLAYWRIGHT_CHROME } : {}
);
const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
const api = (p, init = {}) => ctx.request.fetch(`${BASE}${p}`, { ...init, headers: { origin: BASE, ...(init.headers ?? {}) } });
const bot = (p, data) =>
  ctx.request.fetch(`${BASE}${p}`, { method: "POST", data, headers: { "x-api-key": BOT_KEY, origin: BASE } });
const rnd = () => Math.floor(1000 + Math.random() * 8999);
const convs = async () => ((await (await api("/api/conversations?responsable=todos")).json()).conversations ?? []);
const convDe = async (nombre) => (await convs()).find((c) => c.contact.name === nombre) ?? null;
async function entrante(nombre, texto) {
  await api("/api/dev/wa-mock/inbound", { method: "POST", data: { phoneNumberId: PN, from: `5491155${rnd()}${rnd() % 100}`, name: nombre, text: texto } });
  return hasta(() => convDe(nombre));
}

try {
  console.log("== Preparación ==");
  let r = await api("/api/auth/sign-up/email", { method: "POST", data: { email: EMAIL, password: PASSWORD, name: "Dueña V19" } });
  if (!r.ok()) r = await api("/api/auth/sign-in/email", { method: "POST", data: { email: EMAIL, password: PASSWORD } });
  ok("login", r.ok());
  await api("/api/settings/whatsapp", { method: "PUT", data: { wabaId: "WABA-V19", phoneNumberId: PN, token: "tok-v19" } });
  const page = await ctx.newPage();

  console.log("\n== 1 · La IA contesta → leído ==");
  const IA = `Cliente IA ${S}`;
  let c = await entrante(IA, `hola, info ${S}`);
  ok("entra con 1 no leído", c?.unreadCount === 1, String(c?.unreadCount));
  r = await bot("/api/bot/messages", { conversationId: c.id, text: `Hola! Te paso info ${S}` });
  ok("la IA contesta por /api/bot/messages", r.ok(), `${r.status()} ${await r.text().catch(() => "")}`);
  c = await hasta(async () => {
    const x = await convDe(IA);
    return x && x.unreadCount === 0 ? x : null;
  }, 8000);
  ok("después de la respuesta de la IA, 0 no leídos", c?.unreadCount === 0);

  console.log("\n== 2 · DERIVADO hasta que contesta una persona ==");
  const DER = `Cliente Derivado ${S}`;
  let d = await entrante(DER, `quiero hablar con alguien ${S}`);
  r = await bot("/api/bot/handoff", { conversationId: d.id, reason: "cliente" });
  ok("la IA deriva", r.ok(), `${r.status()}`);
  d = await hasta(async () => ((await convDe(DER))?.derivadoPendiente ? convDe(DER) : null), 8000);
  ok("la lista marca derivadoPendiente", Boolean(d?.derivadoPendiente));
  await page.goto(`${BASE}/inbox?conversation=${d.id}`);
  const filaDer = page.locator("li").filter({ hasText: DER }).first();
  await filaDer.waitFor({ timeout: 15000 });
  ok("el globito dice DERIVADO", (await filaDer.locator("[data-derivado]").innerText().catch(() => "")) === "DERIVADO");
  await page.screenshot({ path: ".tmp/e2e-v19-derivado.png" });
  r = await api(`/api/conversations/${d.id}/messages`, { method: "POST", data: { text: `Hola, soy del equipo ${S}` } });
  ok("una persona contesta", r.ok(), `${r.status()}`);
  const sinDerivado = await hasta(async () => ((await convDe(DER))?.derivadoPendiente === false ? true : null), 8000);
  ok("después de la respuesta de una persona, ya no dice DERIVADO", Boolean(sinDerivado));
  await filaDer.locator("[data-derivado]").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  ok("y el globito DERIVADO se va de la lista", (await filaDer.locator("[data-derivado]").count()) === 0);

  console.log("\n== 4 · Link interno quita los filtros ==");
  const FIL = `Cliente Filtrado ${S}`;
  const f = await entrante(FIL, `consulta filtrada ${S}`);
  // Filtros guardados que dejan afuera a este chat (de otra persona).
  await page.evaluate(() =>
    localStorage.setItem("vocero:bandeja:filtros", JSON.stringify({ responsables: ["usr_nadie"], derivadas: false, etapasOcultas: [] }))
  );
  await page.goto(`${BASE}/inbox?conversation=${f.id}`);
  await page.getByText(`consulta filtrada ${S}`).first().waitFor({ timeout: 15000 }).catch(() => {});
  ok("el chat pedido se abre aunque no entraba en los filtros", (await page.getByText(`consulta filtrada ${S}`).count()) > 0);
  const guardados = await page.evaluate(() => JSON.parse(localStorage.getItem("vocero:bandeja:filtros") ?? "{}"));
  ok("los filtros guardados quedaron limpios", Array.isArray(guardados.responsables) && guardados.responsables.length === 0, JSON.stringify(guardados));

  console.log("\n== 3 · Adjunto con relojito y anillo ==");
  // La subida se demora a propósito para poder ver el estado intermedio.
  await page.route("**/messages/media", async (route) => {
    await espera(2500);
    await route.continue();
  });
  // Una imagen chica de 120×80 (roja) para ver la vista previa en la burbuja.
  const PNG = Buffer.from(
    "iVBORw0KGgoAAAANSUhEUgAAAHgAAABQCAIAAABd+SbeAAAAyklEQVR4Xu3QMQ0AIADAMEAX/lUghiCCXa2BJZtn78F/63+Cx+iI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHTE6YnTE6IjREaMjRkeMjhgdMTpidMToiNERoyNGR4yOGB0xOmJ0xOiI0RGjI0ZHjI4YHbmO3wH0+RRUpQAAAABJRU5ErkJggg==",
    "base64"
  );
  await page.locator("[data-message-id], [data-mensaje]").first().waitFor({ timeout: 10000 }).catch(() => {});
  await page.locator('input[type="file"]').first().setInputFiles({ name: `foto-${S}.png`, mimeType: "image/png", buffer: PNG });
  await page.getByRole("button", { name: "Enviar", exact: true }).click();
  await espera(400);
  const relojito = await page.locator("main, body").locator("svg.lucide-clock3, svg.lucide-clock-3").count();
  ok("el adjunto aparece en el hilo con el relojito", relojito > 0);
  ok("con su vista previa (la imagen local)", (await page.locator('img[src^="blob:"]').count()) >= 1);
  ok("el botón de enviar muestra el anillo de progreso", (await page.locator("svg[data-progreso]").count()) === 1);
  ok("la barra de escribir quedó sin el adjunto", (await page.getByText(`foto-${S}.png`).count()) === 0 || (await page.locator('[aria-label^="Quitar"]').count()) === 0);
  await page.screenshot({ path: ".tmp/e2e-v19-subiendo.png" });
  const real = await hasta(async () => {
    const msgs = (await (await api(`/api/conversations/${f.id}/messages`)).json()).messages ?? [];
    return msgs.find((m) => m.direction === "out" && m.type === "image") ?? null;
  }, 15000);
  ok("el adjunto queda guardado como mensaje real", Boolean(real));
  await page.locator("svg[data-progreso]").waitFor({ state: "detached", timeout: 10000 }).catch(() => {});
  ok("y el anillo desaparece", (await page.locator("svg[data-progreso]").count()) === 0);
  await page.unroute("**/messages/media");

  console.log("\n== 5 · «Ir al chat» gris sin chat ==");
  r = await api("/api/contacts", { method: "POST", data: { name: `Sin Chat ${S}`, phone: `11 ${rnd()} ${rnd()}`, source: "otro" } });
  const sinChat = (await r.json()).contact;
  ok("contacto sin chat creado", Boolean(sinChat?.id));
  r = await api("/api/oportunidades", { method: "POST", data: { nombre: `Op Sin Chat ${S}`, contactId: sinChat.id } });
  ok("oportunidad sin chat creada", r.ok(), `${r.status()} ${await r.text().catch(() => "")}`);
  r = await api("/api/oportunidades", { method: "POST", data: { nombre: `Op Con Chat ${S}`, contactId: f.contact.id } });
  ok("oportunidad con chat creada", r.ok());
  const lista = (await (await api("/api/oportunidades")).json()).oportunidades ?? [];
  const opSin = lista.find((o) => o.nombre === `Op Sin Chat ${S}`);
  const opCon = lista.find((o) => o.nombre === `Op Con Chat ${S}`);
  ok("la API marca conChat", opSin?.conChat === false && opCon?.conChat === true, `${opSin?.conChat} / ${opCon?.conChat}`);
  await page.goto(`${BASE}/oportunidades`);
  await page.getByText(`Op Sin Chat ${S}`).first().click();
  const gris = page.locator('[aria-disabled="true"]').filter({ hasText: "Ir al chat" });
  await gris.waitFor({ timeout: 10000 }).catch(() => {});
  ok("en el panel, «Ir al chat» está gris y sin link", (await gris.count()) === 1);
  await page.screenshot({ path: ".tmp/e2e-v19-ir-al-chat.png" });

  console.log("\n== 6 · Crear contacto desde la oportunidad ==");
  await page.goto(`${BASE}/oportunidades?nueva=1`);
  const ventana = page.getByRole("dialog").first();
  await ventana.waitFor({ timeout: 10000 });
  await ventana.locator("label").filter({ hasText: "Contacto asociado" }).getByRole("combobox").click();
  await page.getByRole("option", { name: "+ Crear contacto nuevo…" }).click();
  const alta = page.getByRole("dialog", { name: "Nuevo contacto" });
  await alta.waitFor({ timeout: 10000 }).catch(() => {});
  ok("se abre la ventana «Nuevo contacto» encima", (await alta.count()) === 1);
  const NUEVO = `Nuevo Desde Op ${S}`;
  await alta.locator("label").filter({ hasText: "Nombre" }).first().locator("input").fill(NUEVO);
  await alta.locator("label").filter({ hasText: "Teléfono" }).locator("input").fill(`11 ${rnd()} ${rnd()}`);
  await alta.getByRole("button", { name: "Crear contacto" }).click();
  await alta.waitFor({ state: "detached", timeout: 20000 }).catch(() => {});
  ok("la ventana del contacto se cierra", (await page.getByRole("dialog", { name: "Nuevo contacto" }).count()) === 0);
  const combo = ventana.locator("label").filter({ hasText: "Contacto asociado" }).getByRole("combobox");
  ok("el contacto nuevo queda elegido", (await combo.innerText()).includes(NUEVO), await combo.innerText());
  ok("la oportunidad sigue abierta (no se envió)", (await ventana.count()) === 1);
  await page.screenshot({ path: ".tmp/e2e-v19-nuevo-contacto.png" });

  console.log("\n== 7 · Asignaciones: ver el chat ==");
  // Quien la crea queda a cargo: se le saca para que espere en la mesa.
  r = await api(`/api/oportunidades/${opCon.id}/responsable`, { method: "PATCH", data: { userId: null } });
  ok("la oportunidad con chat queda sin asignar", r.ok(), `${r.status()}`);
  await page.goto(`${BASE}/asignaciones`);
  const tarjeta = page.locator("article").filter({ hasText: `Op Con Chat ${S}` }).first();
  await tarjeta.waitFor({ timeout: 15000 }).catch(() => {});
  ok("la tarjeta está en la mesa", (await tarjeta.count()) === 1);
  ok("sin desplegar, no hay mensajes cargados", (await tarjeta.locator("[data-chat-desplegado]").count()) === 0);
  await tarjeta.getByRole("button", { name: /Ver chat/ }).click();
  const chat = tarjeta.locator("[data-chat-desplegado]");
  await chat.getByText(`consulta filtrada ${S}`).waitFor({ timeout: 10000 }).catch(() => {});
  ok("«Ver chat» despliega el ida y vuelta", (await chat.getByText(`consulta filtrada ${S}`).count()) === 1);
  ok("la tarjeta sigue sin elegirse al desplegar", (await tarjeta.getAttribute("data-elegida")) === null);
  await page.screenshot({ path: ".tmp/e2e-v19-asignaciones.png" });
  await tarjeta.getByRole("button", { name: /Ocultar chat/ }).click();
  ok("«Ocultar chat» lo pliega", (await tarjeta.locator("[data-chat-desplegado]").count()) === 0);

  console.log("\n== 8 · Tareas: filtro por tipo ==");
  await api("/api/tareas", { method: "POST", data: { titulo: `Llamar ${S}`, tipo: "llamada" } });
  await api("/api/tareas", { method: "POST", data: { titulo: `Visitar ${S}`, tipo: "visita" } });
  await page.goto(`${BASE}/tareas`);
  await page.getByText(`Llamar ${S}`).first().waitFor({ timeout: 15000 });
  ok("se ven las dos tareas", (await page.getByText(`Visitar ${S}`).count()) > 0);
  await page.getByRole("combobox", { name: "Filtrar por tipo de tarea" }).click();
  await page.getByRole("option", { name: "Llamada" }).click();
  await page.keyboard.press("Escape");
  await page.getByText(`Visitar ${S}`).first().waitFor({ state: "detached", timeout: 5000 }).catch(() => {});
  ok("con «Llamada», solo la llamada", (await page.getByText(`Llamar ${S}`).count()) > 0 && (await page.getByText(`Visitar ${S}`).count()) === 0);
  await page.screenshot({ path: ".tmp/e2e-v19-tareas.png" });
} finally {
  await browser.close();
}

console.log(`\n${checks - failures}/${checks} checks en verde`);
process.exit(failures > 0 ? 1 : 0);
