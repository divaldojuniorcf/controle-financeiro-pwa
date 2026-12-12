// Notificações de vencimento (carregado pelo service worker gerado pelo Workbox).
// O servidor manda um push VAZIO às 15h da véspera e às 8h do dia; aqui o aparelho monta a notificação
// com os nomes das contas que vencem amanhã, lidos do IndexedDB local (sem valores).

const BANCO = "controle-financeiro";
const VERSAO = 2; // igual a VERSAO_DB em src/storage/db.ts
const LOJA = "lembretes";

function abrirBanco() {
  return new Promise((ok, erro) => {
    const r = indexedDB.open(BANCO, VERSAO);
    r.onupgradeneeded = () => {
      const d = r.result;
      if (!d.objectStoreNames.contains("dados")) d.createObjectStore("dados");
      if (!d.objectStoreNames.contains(LOJA)) d.createObjectStore(LOJA);
    };
    r.onsuccess = () => ok(r.result);
    r.onerror = () => erro(r.error);
  });
}

async function ler(chave) {
  const d = await abrirBanco();
  return new Promise((ok) => {
    const r = d.transaction(LOJA).objectStore(LOJA).get(chave);
    r.onsuccess = () => ok(r.result || null);
    r.onerror = () => ok(null);
  });
}

async function gravar(chave, valor) {
  const d = await abrirBanco();
  return new Promise((ok) => {
    const t = d.transaction(LOJA, "readwrite");
    t.objectStore(LOJA).put(valor, chave);
    t.oncomplete = () => ok();
    t.onerror = () => ok();
  });
}

/** Aviso de atualização ainda não mostrado neste aparelho (o app grava o endereço do servidor em "_config"). */
async function avisoPendente() {
  try {
    const config = await ler("_config");
    if (!config || !config.urlServidor) return null;
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 4000);
    const r = await fetch(`${config.urlServidor.replace(/\/$/, "")}/avisos/atual`, { signal: ctrl.signal, cache: "no-store" });
    clearTimeout(t);
    const { aviso } = await r.json();
    if (!aviso || aviso.versao === (await ler("_avisoVisto"))) return null;
    return aviso;
  } catch {
    return null;
  }
}

/** Aviso das 8h: contas de hoje. Aviso das 15h (e testes depois do meio-dia): contas de amanhã. */
function diaDoAviso() {
  const d = new Date();
  const hoje = d.getHours() < 12;
  if (!hoje) d.setDate(d.getDate() + 1);
  const p = (n) => String(n).padStart(2, "0");
  const dia = `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  return { dia, hoje, rotulo: `${hoje ? "Vencem hoje" : "Vencem amanhã"} (${p(d.getDate())}/${p(d.getMonth() + 1)})` };
}

async function mostrar() {
  const { dia, hoje, rotulo } = diaDoAviso();
  const [aviso, l] = await Promise.all([avisoPendente(), ler(dia).catch(() => null)]);
  const opcoes = { icon: "icon-192.png", data: { url: self.registration.scope } };
  const mostradas = [];
  if (aviso) {
    await gravar("_avisoVisto", aviso.versao);
    mostradas.push(self.registration.showNotification("Novas atualizações no seu app", { ...opcoes, body: aviso.corpo, tag: "novidades" }));
  }
  if (l) {
    mostradas.push(self.registration.showNotification(rotulo, { ...opcoes, body: l.corpo, tag: `vencimentos-${dia}-${hoje ? "hoje" : "vespera"}` }));
  }
  // O iPhone exige que todo push mostre uma notificação.
  if (!mostradas.length) {
    mostradas.push(self.registration.showNotification("Lembretes de vencimento ativos ✔", {
      ...opcoes, body: hoje ? "Nenhuma conta em aberto vence hoje." : "Nenhuma conta em aberto vence amanhã.", tag: `vencimentos-${dia}`,
    }));
  }
  return Promise.all(mostradas);
}

self.addEventListener("push", (evento) => {
  evento.waitUntil(mostrar());
});

self.addEventListener("notificationclick", (evento) => {
  evento.notification.close();
  evento.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((janelas) => {
      for (const j of janelas) if ("focus" in j) return j.focus();
      return self.clients.openWindow(evento.notification.data?.url || "./");
    }),
  );
});
