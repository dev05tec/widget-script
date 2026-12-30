(() => {
  // IIFE (função executada imediatamente): cria um escopo privado para as variáveis
  // deste arquivo, evitando colisões com nomes usados pelo site que o incorpora.
  // Executa em um escopo isolado e impede instalar o mesmo widget duas vezes na página.
  if (window.__SecullumWidget) return;
  // Copia os atributos data-* enquanto currentScript ainda aponta para este script.
  // Opções: data-token, data-open e data-layout.
  // `?.` (optional chaining) só lê dataset se currentScript existir. `|| {}` fornece
  // um objeto vazio como alternativa e `...` copia os atributos para um objeto próprio.
  const options = { ...(document.currentScript?.dataset || {}) };
  // CONFIGURAÇÃO: troque para false para desativar TODAS as personalizações (injeções no bundle,
  // botão/balão estilizados, animações, layout expandido) e carregar o widget oficial sem alterações.
  // Também dá para desativar por página com data-extensions="false" na tag do script.
  const ENABLE_EXTENSIONS = options.extensions !== undefined ? options.extensions !== "false" : true;

  // ── Sorteio widget antigo (Tiflux) x novo (Bia) ─────────────────────────────────────────────
  // 30/11: a % vem do servidor da Bia (aba Configurar do Fluxo da Bia). O dono pediu: sorteia DE NOVO a cada vez que a
  // página abre (recarregar já pode trocar o widget); nada fica guardado. 0% = todo mundo no antigo; 100% = todo mundo no novo.
  // Testes: ?widget=novo ou ?widget=antigo no endereço da página.
  // Sem resposta do servidor ou falha ao carregar a Bia → widget antigo (o cliente nunca fica sem chat).
  // data-bia-api="https://…" troca o servidor; data-sorteio="false" desliga o sorteio (sempre o antigo).
  const BIA_SERVIDOR = String(options.biaApi || "https://tecnoponto-ia.onrender.com").replace(/\/$/, "");
  try { window.localStorage.removeItem("@BiaWidget:sorteio"); } catch {}   // sorteio guardado da versão anterior: não vale mais
  const avisaVisto = (qual, pessoa, motivo) => {
    try {
      const corpo = JSON.stringify({ qual, pessoa: !!pessoa, motivo: motivo || "" });
      const url = BIA_SERVIDOR + "/tecnoponto-ia/sim/widget/visto";
      if (navigator.sendBeacon) navigator.sendBeacon(url, corpo);
      else fetch(url, { method: "POST", body: corpo, mode: "no-cors", keepalive: true }).catch(() => {});
    } catch {}
  };
  // 02/12 (dono: "deixa o do Tiflux pros outros; o da Bia somente pra mim e pro meu colega"): só vê a Bia o computador
  // LIBERADO no painel (aba Configurar → "Liberar um computador"). O painel dá um link com ?bia_maquina=<chave>: abrindo
  // ele uma vez, a chave fica guardada só neste navegador e sai do endereço. E-mail da empresa, página do suporte e
  // internet da empresa NÃO contam mais (os outros técnicos usam os mesmos). Sem chave = widget do Tiflux.
  const CHAVE_MAQUINA = "bia:maquina";
  const chaveMaquina = (() => {
    try {
      const u = new URL(window.location.href);
      const nova = u.searchParams.get("bia_maquina");
      if (nova !== null) {
        if (/^[\w-]{20,80}$/.test(nova)) window.localStorage.setItem(CHAVE_MAQUINA, nova);
        else if (nova === "tirar") window.localStorage.removeItem(CHAVE_MAQUINA);
        u.searchParams.delete("bia_maquina");
        window.history.replaceState(window.history.state, "", u.pathname + u.search + u.hash);
      }
      return window.localStorage.getItem(CHAVE_MAQUINA) || "";
    } catch { return ""; }
  })();
  let logado = false;   // no Tecnoponto: o sistema já fez as consultas de quem entrou (esperaLogin)
  const sorteiaWidget = async () => {
    // ?widget=antigo força o antigo; ?widget=novo NÃO força mais (01/12: cliente nenhum pode abrir a Bia pelo endereço)
    const forcado = new URLSearchParams(window.location.search).get("widget");
    if (forcado === "antigo") return { qual: "antigo", motivo: "forcado" };
    if (options.sorteio === "false") return { qual: "antigo", motivo: "desligado" };
    let percent = null;
    try {
      // v=3 (02/12): só a chave do computador liberado conta (e-mail da empresa e página do suporte não valem mais)
      const params = ["v=3"];
      if (chaveMaquina) params.push("maquina=" + encodeURIComponent(chaveMaquina));
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 2500);
      const r = await fetch(BIA_SERVIDOR + "/tecnoponto-ia/sim/widget/sorteio?" + params.join("&"), { signal: ctrl.signal, credentials: "omit", cache: "no-store" });
      clearTimeout(t);
      if (r.ok) {
        const d = await r.json();
        percent = Number(d.percent);
        window.__BIA_MODO_TESTE = !!d.so_eu;   // a faixa "Modo teste" no chat da Bia
        window.__BIA_EQUIPE = !!d.so_eu;
      }
    } catch {}
    if (!Number.isFinite(percent)) return { qual: "antigo", motivo: "sem_servidor" };
    if (percent <= 0) return { qual: "antigo", motivo: "zero" };
    if (percent >= 100) return { qual: "novo", motivo: "cem" };
    const qual = Math.random() * 100 < percent ? "novo" : "antigo";
    return { qual, motivo: "sorteio" };
  };
  // Novo = a Bia (bia.js) no modo Tiflux com o token do widget DA EXTENSÃO (30/11, dono: "deve ir no mesmo fluxo que
  // o widget da extensão, que já começa com a IA completa"). O token do antigo (data-token) leva pro fluxo normal do
  // Tiflux (menu/triagem), por isso não é usado aqui. data-bia-token="…" troca, se um dia precisar.
  const TOKEN_NOVO = "d1eec411-48a5-4c95-b056-974bedfa0e6b";   // o mesmo TIFLUX_TOKEN_PADRAO da extensão (content.js)
  const carregaNovo = (casoFalhe) => {
    const token = options.biaToken || TOKEN_NOVO;
    try {
      // conversa aberta com outro token (ex.: o do antigo, antes de 30/11) não vale: começa de novo no fluxo certo
      if (window.localStorage.getItem("bia:tifluxToken") !== JSON.stringify(token)) {
        window.localStorage.removeItem("bia:tifluxSessao");
        window.localStorage.removeItem("bia:tifluxSessaoPro");
      }
      window.localStorage.setItem("bia:modoChat", JSON.stringify("tiflux"));
      window.localStorage.setItem("bia:tifluxToken", JSON.stringify(token));
    } catch {}
    window.__BIA_CLIENTE = true;   // a Bia não pede a senha do simulador pro cliente
    if (options.biaToken) window.__BIA_TOKEN = options.biaToken;   // o bia.js usa este (senão, o token da extensão)
    const s = document.createElement("script");
    s.src = BIA_SERVIDOR + "/bia.js";
    s.async = true;
    s.dataset.biaWidgetSorteio = "novo";
    let feito = false;
    const falhou = () => { if (feito) return; feito = true; s.remove(); casoFalhe(); };
    s.onload = () => { feito = true; };
    s.onerror = falhou;
    setTimeout(() => { if (!window.__biaSite) falhou(); }, 15000);
    (document.head || document.documentElement).appendChild(s);
  };
  const state = { initialized: false };
  // 30/11 (dono): as injeções no widget do Tiflux (fila do atendente, prévia de comentário…) só existem no widget
  // ANTIGO. Se o sorteio der o novo (Bia), nada disto é instalado na página.
  let injecoesProntas = false;
  const instalaInjecoes = () => {
    if (injecoesProntas) return;
    injecoesProntas = true;
    // A fila acompanha mensagens renderizadas, inclusive as recebidas por eventos.
    // Só o clique arma a fila; mensagens já presentes nesse momento são histórico.
    const agentQueues = new Map();
    const AGENT_REPLY_DELAY_MS = 2000;
    const messageKey = (message) => String(message.id || message._id || `${message.created_at}|${message.body}`);
    const queueKey = (message) => `${message.chat_id || "current"}|${messageKey(message)}`;
    const sentStorageKey = (message) => `@SecullumWidget:Sent:${options.token || window.TifluxWidgetConfig?.token || DEFAULT_WIDGET_CONFIG.token}:${queueKey(message)}`;
    const wasSent = (message) => {
      if (agentQueues.get(queueKey(message))?.status === "sent") return true;
      try { return window.localStorage.getItem(sentStorageKey(message)) === "sent"; } catch { return false; }
    };
    window.__SecullumAgentStatus = (message) => wasSent(message) ? "sent" : agentQueues.get(queueKey(message))?.status || "idle";
    window.__SecullumQueueAgentMessage = (message) => {
      const queue = agentQueues.get(queueKey(message));
      if (!queue || queue.status !== "idle" || wasSent(message)) return;
      queue.seen = new Set(queue.messages.map(messageKey));
      queue.since = Math.max(Date.parse(message.created_at) || 0, ...queue.messages.map((item) => Date.parse(item.created_at) || 0));
      queue.status = "waiting";
      queue.refresh?.();
    };
    // Remove comentários internos e separa o trecho "mensagem para o atendente" em um cartão próprio.
    // Roda a cada renderização da lista; nunca pode lançar erro (uma exceção aqui deixaria o chat em branco).
    window.__SecullumTransformMessages = (input) => {
      if (!Array.isArray(input)) return input;
      try {
        const markerText = "Olá, a assistente virtual me orientou a enviar esta mensagem para detalhar " + "o caso.";
        const toText = (value) => {
          if (typeof value === "string") return value;
          if (value == null) return "";
          if (typeof value === "object") {
            const text = value.message ?? value.text ?? value.body ?? value.content?.text;
            return typeof text === "string" ? text : JSON.stringify(value);
          }
          return String(value);
        };
        const result = [];
        for (let message of input) {
          if (!message || typeof message !== "object") { result.push(message); continue; }
          if (message.type === "comment") {
            if (typeof message.body === "string") window.__SecullumCommentBodies.add(message.body);
            continue;
          }
          if (typeof message.body !== "string" || typeof message.message !== "string") {
            // Mensagem por webhook/evento pode trazer o corpo como objeto; o componente do Tiflux espera texto e quebra (tela branca).
            if (typeof message.body !== "string") console.warn("[SecullumWidget] Mensagem com corpo que não é texto; convertendo.", message);
            const body = toText(message.body ?? message.message);
            message = { ...message, body, message: toText(message.message ?? body) };
          }
          if (!message.out) {
            const index = message.body.indexOf(markerText);
            if (index >= 0) {
              const before = message.body.slice(0, index);
              const copy = { ...message, type: "secullum-agent-copy", body: message.body.slice(index), id: (message.id || message._id || "secullum-agent-copy") + "-copy" };
              if (before.trim()) result.push({ ...message, body: before });
              result.push(copy);
              continue;
            }
          }
          result.push(message);
        }
        return result;
      } catch (error) {
        console.error("[SecullumWidget] Falha ao preparar as mensagens; exibindo sem personalização.", error);
        return input;
      }
    };
    window.__SecullumObserveAgentMessages = (messages, send, refresh) => {
      if (!Array.isArray(messages)) return;
      try { observeAgentMessages(messages, send, refresh); } catch (error) {
        console.error("[SecullumWidget] Falha ao acompanhar mensagens do atendente", error);
      }
    };
    const observeAgentMessages = (messages, send, refresh) => {
      for (const copy of messages.filter((message) => message.type === "secullum-agent-copy")) {
        const key = queueKey(copy);
        let queue = agentQueues.get(key);
        if (!queue) {
          queue = { status: wasSent(copy) ? "sent" : "idle", seen: new Set(messages.map(messageKey)) };
          agentQueues.set(key, queue);
        }
        queue.messages = messages;
        queue.refresh = refresh;
        const arrived = messages.filter((message) => !queue.seen.has(messageKey(message)));
        messages.forEach((message) => queue.seen.add(messageKey(message)));
        const agentArrived = arrived.some((message) => {
          const name = typeof message.name === "string" ? message.name.trim() : "";
          return !message.out && message.type !== "comment" && message.type !== "secullum-agent-copy"
            && message.is_ai !== true && message.ia_ai !== true && name && name.toLocaleLowerCase("pt-BR") !== "assistente virtual"
            && (!copy.chat_id || !message.chat_id || copy.chat_id === message.chat_id)
            && Date.parse(message.created_at) >= queue.since;
        });
        if (queue.status !== "waiting" || wasSent(copy) || !agentArrived || typeof send !== "function") continue;
        queue.status = "scheduled";
        refresh();
        setTimeout(() => {
          if (queue.status !== "scheduled" || wasSent(copy)) {
            if (wasSent(copy)) queue.status = "sent";
            queue.refresh?.();
            return;
          }
          queue.status = "sending";
          queue.refresh?.();
          Promise.resolve().then(() => send({ message: copy.body })).then(() => {
            queue.status = "sent";
            try { window.localStorage.setItem(sentStorageKey(copy), "sent"); } catch (error) {
              console.error("[SecullumWidget] Não foi possível persistir a trava de reenvio", error);
            }
          }, (error) => {
            queue.status = "error";
            console.error("[SecullumWidget] Falha ao enviar mensagem para atendente", error);
          }).finally(() => queue.refresh?.());
        }, AGENT_REPLY_DELAY_MS);
      }
    };
    window.__SecullumCommentBodies ||= new Set();
    window.__SecullumIsCommentPreview = (conversation) => {
      if (conversation?.last_message_type === "comment" || conversation?.last_message?.type === "comment") return true;
      const lastMessage = conversation?.last_message;
      if (window.__SecullumCommentBodies.has(lastMessage)) return true;
      if (typeof lastMessage === "string") {
        try {
          const parsed = JSON.parse(lastMessage);
          return parsed?.type === "comment" || window.__SecullumCommentBodies.has(parsed?.body);
        } catch {}
      }
      return false;
    };
  };
  window.__SecullumWidget = state;
  // 30/12: a resposta mandada pelo webhook pode não chegar em tempo real, e o widget oficial não busca de novo na aba
  // que enviou. Depois do envio, busca as mensagens nos segundos abaixo (no máximo 3 consultas por mensagem; o Tiflux
  // bloqueia com 429 quem pergunta demais). Para quando vem resposta depois da mensagem enviada, quando o cliente manda
  // outra (recomeça a contagem) ou quando a consulta falha (o widget devolve null, inclusive no 429). Com a aba
  // escondida não consulta. Não usa nada das outras personalizações: continua valendo se elas saírem do ar.
  const CONSULTAS_MS = [2000, 4000, 15000];
  // os passos do fluxo do Tiflux não são resposta
  const ehResposta = (m) => !m.out && m.type !== "comment"
    && !/^\s*(fluxo_\d+|Enviar mensagem)\s*$/i.test(typeof m.body === "string" ? m.body : "");
  const respondeu = (lista, clientMessageId) => {
    const minha = lista.find((m) => m.client_message_id === clientMessageId);
    const desde = minha && Date.parse(minha.created_at);
    return !!desde && lista.some((m) => ehResposta(m) && Date.parse(m.created_at) >= desde);
  };
  let consultas = 0;   // muda a cada envio: a série anterior para
  const buscaDepoisDoEnvio = (clientMessageId, carrega, naTela) => {
    const serie = ++consultas;
    // Se a resposta já chegou em tempo real, não consulta nada: mensagem nova na tela, que não é do cliente.
    const antes = new Set(naTela().map((m) => m.id));
    const jaNaTela = () => naTela().some((m) => !antes.has(m.id) && ehResposta(m));
    const inicio = Date.now();
    const agenda = (i) => {
      if (i >= CONSULTAS_MS.length) return;
      setTimeout(async () => {
        if (serie !== consultas || jaNaTela()) return;
        if (document.hidden) return agenda(i + 1);
        let lista = null;
        try { lista = await carrega(); } catch {}
        console.info(`[SecullumWidget] busca ${i + 1} de ${CONSULTAS_MS.length}: ${!lista ? "a consulta falhou" : respondeu(lista, clientMessageId) ? "resposta chegou" : "ainda sem resposta"}`);
        if (serie === consultas && lista && !respondeu(lista, clientMessageId)) agenda(i + 1);
      }, Math.max(0, inicio + CONSULTAS_MS[i] - Date.now()));
    };
    agenda(0);
  };

  const TIFLUX_SCRIPT_URL = "https://public-assets.tiflux.com/widget/tiflux-widget.iife.js";
  const DEFAULT_WIDGET_CONFIG = {
    // Valores de posicionamento e autenticação usados quando a página não os sobrescreve.
    token: "4dbbca22-ea44-4171-a4c7-23b3031a77d4",
    xOffset: 24,
    yOffset: 24,
    // identify: {
    //   name: "Nome do usuário",
    //   email: "email@empresa.com",
    //   phone: "11999990000",
    //   externalId: "id-do-usuario",
    // },
  };

  // Baixa a distribuição oficial, aplica os filtros e ações locais e executa.
  // Retorna uma Promise resolvida somente quando a API pública está disponível.
  const loadTifluxWidget = () => {
    const installed = document.querySelector(`script[src="${TIFLUX_SCRIPT_URL}"]`);
    if (window.TifluxWidget?.init || installed) {
      return Promise.reject(new Error("O widget oficial já foi carregado. Remova a tag duplicada e recarregue a página."));
    }
    const loadVanillaWidget = (reason) => {
      if (ENABLE_EXTENSIONS) console.warn("[SecullumWidget] As personalizações locais falharam; carregando o widget vanilla do Tiflux.", reason);
      return new Promise((resolve, reject) => {
        const loader = document.createElement("script");
        loader.src = TIFLUX_SCRIPT_URL;
        loader.async = true;
        loader.dataset.secullumVanilla = "true";
        const finish = (error) => {
          clearTimeout(timeout);
          loader.removeEventListener("load", onLoad);
          loader.removeEventListener("error", onError);
          if (error) {
            loader.remove();
            reject(error);
          } else if (window.TifluxWidget?.init) {
            resolve();
          } else {
            loader.remove();
            reject(new Error("O script vanilla do Tiflux não inicializou o widget."));
          }
        };
        const onLoad = () => finish();
        const onError = () => finish(new Error("Não foi possível carregar o script vanilla do Tiflux."));
        const timeout = setTimeout(() => finish(new Error("O carregamento vanilla do widget excedeu 30 segundos.")), 30000);
        loader.addEventListener("load", onLoad, { once: true });
        loader.addEventListener("error", onError, { once: true });
        document.head.appendChild(loader);
      });
    };
    if (!ENABLE_EXTENSIONS) return loadVanillaWidget("extensões desativadas por configuração");
    return (async () => {
      let response;
      try {
        response = await fetch(TIFLUX_SCRIPT_URL, {
          mode: "cors",
          credentials: "omit",
          referrerPolicy: "no-referrer",
        });
        if (!response.ok) throw new Error(`Falha ao baixar o widget do Tiflux (${response.status}).`);
      } catch (error) {
        return loadVanillaWidget(error);
      }

      let source;
      try {
        source = await response.text();
      } catch (error) {
        return loadVanillaWidget(error);
      }
      // Confere os anchors; se a distribuição mudar, o loader usa o script vanilla.
      const injectOnce = (input, anchor, injected) => {
        const index = input.indexOf(anchor);
        if (index < 0 || input.indexOf(anchor, index + anchor.length) >= 0) {
          throw new Error("A distribuição do widget mudou; as personalizações locais precisam ser revisadas.");
        }
        return input.slice(0, index) + injected + input.slice(index + anchor.length);
      };
      // Busca depois do envio (buscaDepoisDoEnvio): injeção separada, vale mesmo se as personalizações abaixo falharem.
      let soBusca = null;
      try {
        const enviado = 'Wo.emit({type:"message_sent",clientMessageId:n})';
        source = injectOnce(source, enviado,
          "(window.__SecullumAfterSend&&window.__SecullumAfterSend(n,()=>U.current({silent:!0}),()=>P.current)," + enviado + ")");
        window.__SecullumAfterSend = buscaDepoisDoEnvio;
        soBusca = source;
      } catch (error) {
        console.warn("[SecullumWidget] A busca depois do envio ficou de fora: o widget do Tiflux mudou.", error);
      }
      try {
      const injections = [
        [
          'Fe=({messages:e,loading:t=!1,loadingMore:n=!1,hasMoreMessages:r=!1,isTyping:i=!1,primaryColor:o,onLoadMore:a,onSelectOption:s,onRetryMessage:l,footer:c,optionsLocked:u=!1})=>{const',
          'Fe=({messages:__secullumRaw,loading:t=!1,loadingMore:n=!1,hasMoreMessages:r=!1,isTyping:i=!1,primaryColor:o,onLoadMore:a,onSelectOption:s,onRetryMessage:l,footer:c,optionsLocked:u=!1,onSendMessage:z})=>{const[__secullumRevision,__secullumRefresh]=(0,C.useState)(0),e=(0,C.useMemo)(()=>window.__SecullumTransformMessages(__secullumRaw),[__secullumRaw]);(0,C.useEffect)(()=>{window.__SecullumObserveAgentMessages(e,z,()=>__secullumRefresh(t=>t+1))},[e,z]);const',
        ],
        [
          'e.map((e,t)=>(0,T.jsx)(Re,{message:e,primaryColor:o,onSelectOption:s,onRetry:l,optionsEnabled:t===v}',
          'e.map((e,t)=>(0,T.jsx)(Re,{message:e,primaryColor:o,onSelectOption:s,onRetry:l,onSendToAgent:z,optionsEnabled:t===v}',
        ],
        [
          'var Re=({message:e,primaryColor:t,onSelectOption:n,onRetry:r,optionsEnabled:i=!0})=>{const{t:o}=R(),',
          'const __secullumMarkdown=(value,color="#2563eb",background="#f1f1f1",embedLinks=!1)=>{const escapeHtml=(text)=>String(text).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/"/g,"&quot;").replace(/\\x27/g,"&#39;"),renderInline=(text)=>{let rendered=escapeHtml(text).replace(/\\*\\*(.+?)\\*\\*/g,"<strong>$1</strong>").replace(/__(.+?)__/g,"<strong>$1</strong>").replace(/\\*(.+?)\\*/g,"<em>$1</em>").replace(/_(.+?)_/g,"<em>$1</em>");if(embedLinks){rendered=rendered.replace(/https?:\\/\\/[^\\s<]+/g,(url)=>`<span style="display:block;margin:5px 0;overflow:hidden"><style>@media (prefers-reduced-motion:no-preference){.secullum-link-card summary,.secullum-link-card a,.secullum-link-card span[data-link-toggle]{transition:color .42s ease,background-color .42s ease,border-color .42s ease}.secullum-link-card .secullum-link-preview{display:grid;grid-template-rows:0fr;width:0;opacity:0;transform:translateY(-6px);transition:grid-template-rows .8s cubic-bezier(.22,.61,.36,1),width .8s cubic-bezier(.22,.61,.36,1),opacity .55s ease,transform .8s cubic-bezier(.22,.61,.36,1)}.secullum-link-card .secullum-link-preview-inner{overflow:hidden}.secullum-link-card[open] .secullum-link-preview{grid-template-rows:1fr;width:min(560px,60vw);opacity:1;transform:translateY(0)}.secullum-link-card summary:focus-visible{outline:2px solid #2563eb;outline-offset:3px;border-radius:4px}}@media (prefers-reduced-motion:reduce){.secullum-link-card .secullum-link-preview{display:block;width:min(560px,60vw);opacity:1;transform:none}.secullum-link-card .secullum-link-preview-inner{overflow:visible}}</style><details class="secullum-link-card" style="display:inline-block;width:fit-content;max-width:100%;margin:0;border:1px solid #e5e7eb;border-radius:6px;padding:6px 8px" ontoggle="const b=this.querySelector(\\x27[data-link-toggle]\\x27);if(b)b.textContent=this.open?\\x27Ocultar\\x27:\\x27Visualizar\\x27;const p=this.querySelector(\\x27.secullum-link-preview\\x27);if(p)p.setAttribute(\\x27aria-hidden\\x27,String(!this.open))"><summary aria-label="Opções para visualizar o link" style="display:flex;align-items:center;gap:8px;list-style:none;cursor:pointer;flex-wrap:nowrap"><a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Abrir link ${url}" onclick="event.stopPropagation()" onmouseover="this.style.color=\\x27#1d4ed8\\x27" onmouseout="this.style.color=\\x27${color}\\x27" style="min-width:0;flex:1 1 auto;max-width:none;overflow-wrap:normal;word-break:normal;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:${color};font-size:13px;font-weight:500;text-decoration:underline">${url}</a><span data-link-actions style="display:inline-flex;flex:0 0 auto;align-items:center;gap:6px;white-space:nowrap"><span data-link-toggle role="button" aria-label="Visualizar link incorporado" style="display:inline-flex;align-items:center;gap:4px;padding:3px 7px;border:1px dotted #93c5fd;border-radius:5px;background:#f8fafc;color:${color};font-size:11px;font-weight:600;line-height:16px">Visualizar</span><a href="${url}" target="_blank" rel="noopener noreferrer" aria-label="Abrir link em nova aba" onclick="event.stopPropagation()" style="display:inline-flex;align-items:center;padding:3px 7px;border:1px dotted #cbd5e1;border-radius:5px;background:#fff;color:${color};font-size:11px;font-weight:600;line-height:16px;text-decoration:none">Abrir</a></span></summary><div class="secullum-link-preview" aria-hidden="true"><div class="secullum-link-preview-inner"><iframe src="${url}" title="Visualização incorporada de ${url}" loading="lazy" allow="fullscreen" sandbox="allow-scripts allow-same-origin allow-forms allow-popups allow-top-navigation-by-user-activation" style="display:block;width:100%;height:320px;margin-top:8px;border:1px solid #e5e7eb;border-radius:6px;background:white"></iframe></div></div></details></span>`)}return rendered};return String(value??"").split(/\\r?\\n/).map((line)=>{const heading=line.match(/^(#{1,6})\\s+(.+)$/);if(heading){const level=heading[1].length;const sizes={1:"20px",2:"18px",3:"16px",4:"15px",5:"14px",6:"14px"};return `<h${level} style="margin:6px 0 2px;font-size:${sizes[level]};font-weight:700;line-height:1.15;color:${color}">${renderInline(heading[2])}</h${level}>`}const checklist=line.match(/^\\s*[-*]\\s+\\[([ xX])\\]\\s+(.+)$/);if(checklist){const isChecked="x"===checklist[1].toLowerCase(),checked=isChecked?"true":"false",textStyle=isChecked?"opacity:.65":"";return `<label style="display:flex;align-items:flex-start;gap:7px;margin:2px 0;cursor:pointer;line-height:18px"><div role="checkbox" tabindex="0" aria-checked="${checked}" onclick="this.classList.toggle(\\x27checked\\x27);this.setAttribute(\\x27aria-checked\\x27,this.classList.contains(\\x27checked\\x27));this.textContent=this.classList.contains(\\x27checked\\x27)?\\x27✓\\x27:\\x27\\x27;this.style.backgroundColor=this.classList.contains(\\x27checked\\x27)?\\x27${color}\\x27:\\x27${background}\\x27;this.nextElementSibling.style.opacity=this.classList.contains(\\x27checked\\x27)?\\x27.65\\x27:\\x271\\x27" onkeydown="if(event.key===\\x27Enter\\x27||event.key===\\x27 \\x27){event.preventDefault();this.click()}" style="display:flex;align-items:center;justify-content:center;width:16px;height:16px;flex:0 0 auto;margin:1px 0 0;border:1px solid ${color};border-radius:4px;background:${isChecked?color:background};color:white;font-size:11px;font-weight:700;line-height:1;cursor:pointer;user-select:none">${isChecked?"✓":""}</div><span style="${textStyle}">${renderInline(checklist[2])}</span></label>`}return renderInline(line)}).join("<br>")};class __SecullumBoundary extends C.Component{constructor(e){super(e);this.state={failed:!1,message:e.message}}static getDerivedStateFromError(){return{failed:!0}}static getDerivedStateFromProps(e,t){return e.message!==t.message?{failed:!1,message:e.message}:null}componentDidCatch(e){console.error("[SecullumWidget] Falha ao renderizar mensagem; ela foi ocultada para não derrubar o chat.",e)}render(){return this.state.failed?null:this.props.children}}const __SecullumCopy=({message:e,primaryColor:t})=>{const __secullumText=e.body,__secullumButtonStyle={padding:"7px 10px",border:"1px solid #d1d5db",borderRadius:"6px",background:"white",color:"#293239",fontSize:"13px",fontWeight:500,fontFamily:"Be Vietnam Pro, sans-serif",lineHeight:"18px",cursor:"pointer"},__secullumSendButtonStyle={...__secullumButtonStyle,background:t,color:"white",borderColor:t};return(0,T.jsxs)("div",{style:{display:"flex",justifyContent:"flex-start",marginBottom:"12px"},children:[(0,T.jsx)("div",{style:{maxWidth:"75%",border:"1px dashed #cbd5e1",borderRadius:8,borderTopLeftRadius:2,padding:"12px",backgroundColor:"#f8fafc",color:"#293239",fontSize:"14px",lineHeight:"20px",whiteSpace:"pre-wrap",wordBreak:"break-word"},children:[(0,T.jsx)("div",{style:{fontSize:"12px",fontWeight:600,color:"#475569",marginBottom:"6px"},children:"Mensagem para enviar"}),(0,T.jsx)("div",{children:__secullumText}),(0,T.jsxs)("div",{style:{display:"flex",gap:"8px",marginTop:"10px",flexWrap:"wrap"},children:[(0,T.jsx)("button",{type:"button",style:__secullumButtonStyle,onClick:async e=>{const button=e.currentTarget;try{if(navigator.clipboard?.writeText)await navigator.clipboard.writeText(__secullumText);else{const area=document.createElement("textarea");area.value=__secullumText;area.style.position="fixed";area.style.opacity="0";document.body.appendChild(area);area.select();try{if(!document.execCommand("copy"))throw Error("Clipboard indisponível")}finally{area.remove()}}button.textContent="Copiado";setTimeout(()=>{button.textContent="Copiar texto"},1500)}catch(error){console.error("[SecullumWidget] Falha ao copiar mensagem",error)}},children:"Copiar texto"}),"idle"===window.__SecullumAgentStatus(e)?(0,T.jsx)("button",{type:"button",style:__secullumSendButtonStyle,onClick:()=>window.__SecullumQueueAgentMessage(e),children:"Enviar para atendente"}):"waiting"===window.__SecullumAgentStatus(e)?(0,T.jsxs)("div",{role:"status","aria-live":"polite",style:{display:"flex",flexDirection:"column",alignItems:"center",justifyContent:"center",textAlign:"center",gap:"8px",flexBasis:"100%",boxSizing:"border-box",padding:"12px",border:"1px solid #bfdbfe",borderRadius:"8px",background:"#eff6ff",color:"#1e40af",whiteSpace:"normal"},children:[(0,T.jsx)("svg",{width:20,height:20,viewBox:"0 0 24 24",fill:"none",stroke:"currentColor",strokeWidth:1.7,strokeLinecap:"round",strokeLinejoin:"round","aria-hidden":true,style:{flexShrink:0,marginTop:"1px"},children:[(0,T.jsx)("circle",{cx:12,cy:12,r:9}),(0,T.jsx)("path",{d:"M12 7v5l3 2"})]}),(0,T.jsxs)("div",{style:{minWidth:0},children:[(0,T.jsx)("div",{style:{fontSize:"13px",fontWeight:600,lineHeight:"20px"},children:"Aguardando atendente"}),(0,T.jsx)("div",{style:{fontSize:"12px",fontWeight:400,lineHeight:"18px",marginTop:"2px",color:"#475569"},children:"Sua mensagem será enviada automaticamente assim que um atendente responder."})]})]}):(0,T.jsx)("span",{role:"status",style:{fontSize:"12px",color:"#475569"},children:({scheduled:"Atendente respondeu. Enviando em instantes...",waiting:"Será enviada quando o chat for assumido",sending:"Enviando...",sent:"Enviado",error:"Falha ao enviar. Copie o texto para enviar manualmente."})[window.__SecullumAgentStatus(e)]})]})]})]})};var Re=(e)=>(0,T.jsx)(__SecullumBoundary,{message:e.message,children:"secullum-agent-copy"===e.message?.type?(0,T.jsx)(__SecullumCopy,e):(0,T.jsx)(__SecullumBase,e)});var __SecullumBase=({message:e,primaryColor:t,onSelectOption:n,onRetry:r,optionsEnabled:i=!0})=>{const{t:o}=R(),',
        ],
        [
          'dangerouslySetInnerHTML:{__html:Te("string"==typeof e.body?e.body:JSON.stringify(e.body),a?l:"#2563eb")}',
          'dangerouslySetInnerHTML:{__html:__secullumMarkdown("string"==typeof e.body?e.body:JSON.stringify(e.body),t,a?t:"#f1f1f1",!a&&"comment"!==e.type&&"secullum-agent-copy"!==e.type)}',
        ],
        [
          'dangerouslySetInnerHTML:{__html:Te("string"==typeof e.body?e.body:e.message??"")}',
          'dangerouslySetInnerHTML:{__html:Te("string"==typeof e.body?e.body:"string"==typeof e.message?e.message:JSON.stringify(e.message??e.body??""))}',
        ],
        [
          'Fe,{messages:tt,loading:a,loadingMore:s,hasMoreMessages:l,onLoadMore:c,isTyping:d,primaryColor:n.primary_color,onRetryMessage:v,onSelectOption:',
          'Fe,{messages:tt,loading:a,loadingMore:s,hasMoreMessages:l,onLoadMore:c,isTyping:d,primaryColor:n.primary_color,onRetryMessage:v,onSendMessage:b,onSelectOption:',
        ],
        [
          '}(e.last_message||""));return',
          '}((window.__SecullumIsCommentPreview(e)?"":e.last_message)||""));return',
        ],
      ];
      for (const [anchor, injected] of injections) source = injectOnce(source, anchor, injected);
      } catch (error) {
        if (!soBusca) return loadVanillaWidget(error);
        console.warn("[SecullumWidget] As personalizações locais falharam; fica só a busca depois do envio.", error);
        source = soBusca;
      }

      return new Promise((resolve, reject) => {
        const loader = document.createElement("script");
        const objectUrl = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
        loader.src = objectUrl;
        loader.async = true;
        loader.dataset.secullumInjected = "true";
        const timeout = setTimeout(() => finish(new Error("O carregamento do widget excedeu 30 segundos.")), 30000);
        const finish = (error) => {
          clearTimeout(timeout);
          loader.removeEventListener("load", onLoad);
          loader.removeEventListener("error", onError);
          URL.revokeObjectURL(objectUrl);
          if (error) {
            loader.remove();
            reject(error);
          } else if (window.TifluxWidget?.init) {
            resolve();
          } else {
            loader.remove();
            reject(new Error("O script do Tiflux não inicializou o widget."));
          }
        };
        const onLoad = () => finish();
        const onError = () => finish(new Error("Não foi possível executar o widget injetado."));
        loader.addEventListener("load", onLoad, { once: true });
        loader.addEventListener("error", onError, { once: true });
        document.head.appendChild(loader);
      }).catch((error) => loadVanillaWidget(error));
    })();
  };

  // Aguarda o DOM interno do widget (ShadowRoot) para aplicar o layout expandido:
  // painel centralizado no desktop e tela inteira em larguras de até 600 px.
  // `setInterval` agenda novas tentativas sem bloquear a página; o callback para assim
  // que a ShadowRoot existe ou depois do prazo. Shadow DOM isola o HTML do widget.
  const initializeExpandedLayout = (loadingStyle) => {
    // O widget cria sua raiz de forma assíncrona; a consulta periódica cobre esse atraso.
    const startedAt = Date.now();
    const waitForWidget = setInterval(() => {
      const root = document.querySelector("#tiflux-widget-root");

      if (!root?.shadowRoot) {
        // Evita ocultar a página indefinidamente se o widget não criar a raiz.
        if (Date.now() - startedAt >= 30000) {
          clearInterval(waitForWidget);
          loadingStyle?.remove();
        }
        return;
      }

      clearInterval(waitForWidget);
      loadingStyle?.remove();

      // Esta função pequena evita repetir o seletor quando o layout for recalculado.
      const getInternalButton = () =>
        // É o botão de abrir/fechar do componente original, localizado dentro do Shadow DOM.
        root.shadowRoot.querySelector("#tiflux-widget-app > button");

      let observer;
      // Funções declaradas aqui formam uma closure: conseguem ler `root`, `observer` e
      // `mobile` da inicialização sem armazenar esses valores em variáveis globais.
      const syncWidget = () => {
        // Pausa a observação para que as mudanças de estilo abaixo não gerem um ciclo.
        observer?.disconnect();
        const button = getInternalButton();
        const app = root.shadowRoot.querySelector("#tiflux-widget-app");
        const widgetPage = app?.querySelector(":scope > div");
        // Lê a largura atual para recalcular o painel após rotação ou redimensionamento.
        // matchMedia avalia uma regra CSS e `matches` informa se ela vale neste viewport.
        const mobile = window.matchMedia("(max-width: 600px)").matches;

        if (button) {
          // No modo expandido, esconde o botão flutuante e mostra a raiz que o contém.
          if (button.style.visibility !== "hidden") {
            button.style.setProperty("visibility", "hidden", "important");
          }

          if (root.style.visibility !== "visible") {
            root.style.setProperty("visibility", "visible", "important");
          }
        }

        if (widgetPage) {
          widgetPage.querySelectorAll("img, svg").forEach((icon) => {
            const box = icon.getBoundingClientRect();
            const nearTitle = icon.parentElement?.textContent?.trim().length > 0;
            if (nearTitle && box.width > 0 && box.height > 0 && Math.abs(box.width - box.height) > 1) {
              const side = `${Math.max(box.width, box.height)}px`;
              icon.style.setProperty("width", side, "important");
              icon.style.setProperty("height", side, "important");
              icon.style.setProperty("object-fit", "cover", "important");
            }
          });
          // Desktop: painel central limitado a 1400 px; celular: painel de ponta a ponta.
          const viewportHeight = mobile ? "100dvh" : "80vh";
          root.style.setProperty("position", "fixed", "important");
          root.style.setProperty("inset", "0", "important");
          root.style.setProperty("width", "100vw", "important");
          root.style.setProperty("height", mobile ? "100dvh" : "100vh", "important");

          widgetPage.style.setProperty("position", "fixed", "important");
          widgetPage.style.setProperty("top", mobile ? "0" : "50%", "important");
          widgetPage.style.setProperty("left", mobile ? "0" : "50%", "important");
          widgetPage.style.setProperty("transform", mobile ? "none" : "translate(-50%, -50%)", "important");
          widgetPage.style.setProperty("width", mobile ? "100vw" : "min(80vw, 1400px)", "important");
          widgetPage.style.setProperty("height", viewportHeight, "important");
          widgetPage.style.setProperty("max-width", mobile ? "100vw" : "1400px", "important");
          widgetPage.style.setProperty("max-height", mobile ? "100dvh" : "none", "important");
          widgetPage.style.setProperty("border-radius", mobile ? "0" : "12px", "important");
          widgetPage.style.setProperty("border", "none", "important");
          widgetPage.style.setProperty("box-sizing", "border-box", "important");
          widgetPage.style.setProperty("box-shadow", mobile ? "none" : "0 8px 32px 8px rgba(52, 110, 188, 0.08)", "important");

          widgetPage
            .querySelectorAll('[aria-label="Recolher"], [aria-label="Fechar"]')
            .forEach((button) => {
              button.style.setProperty("display", "none", "important");
            });
        }
        observer?.observe(root.shadowRoot, {
          childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class"],
        });
      };

      // O viewport visual também muda quando o teclado virtual abre no celular.
      window.addEventListener("resize", syncWidget);
      window.visualViewport?.addEventListener("resize", syncWidget);

      // MutationObserver chama syncWidget quando o próprio Tiflux altera o DOM observado.
      observer = new MutationObserver(syncWidget);

      observer.observe(root.shadowRoot, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style", "class"],
      });

      syncWidget();
    }, 100);
  };

  // Destaca o launcher quando o widget está fechado, mantendo o clique no botão original.
  const initializeFloatingLauncher = () => {
    const startedAt = Date.now();
    const waitForWidget = setInterval(() => {
      const root = document.querySelector("#tiflux-widget-root");
      const shadow = root?.shadowRoot;
      const button = shadow?.querySelector("#tiflux-widget-app > button");

      if (!button) {
        if (Date.now() - startedAt >= 30000) clearInterval(waitForWidget);
        return;
      }

      clearInterval(waitForWidget);
      if (!shadow.querySelector("[data-secullum-launcher-style]")) {
        const style = document.createElement("style");
        style.dataset.secullumLauncherStyle = "true";
        style.textContent = `
          @keyframes secullum-launcher-pop {
            0% { opacity: 0; scale: .3; rotate: -25deg; }
            60% { opacity: 1; scale: 1.12; rotate: 4deg; }
            100% { opacity: 1; scale: 1; rotate: 0deg; }
          }
          @keyframes secullum-launcher-ring {
            0% { transform: scale(1); opacity: .4; }
            35%, 100% { transform: scale(1.6); opacity: 0; }
          }
          @keyframes secullum-icon-in {
            from { opacity: 0; transform: scale(.4) rotate(-90deg); }
            to { opacity: 1; transform: scale(1) rotate(0); }
          }
          @keyframes secullum-label-in {
            from { opacity: 0; translate: 14px 0; scale: .92; }
            to { opacity: 1; translate: 0 0; scale: 1; }
          }
          @keyframes secullum-panel-in {
            from { opacity: 0; translate: 0 18px; scale: .94; }
            to { opacity: 1; translate: 0 0; scale: 1; }
          }

          #tiflux-widget-app > button[data-secullum-launcher] {
            background: linear-gradient(145deg, #60a5fa 0%, #2563eb 55%, #1e40af 100%) !important;
            border: 1px solid rgba(255,255,255,.85) !important;
            box-shadow:
              0 10px 28px rgba(37,99,235,.38),
              0 3px 8px rgba(30,64,175,.25),
              inset 0 1px 1px rgba(255,255,255,.45) !important;
            transform: none !important;
            transition: transform .7s cubic-bezier(.34,1.4,.64,1), box-shadow .5s ease, filter .5s ease !important;
            animation: secullum-launcher-pop 1.1s cubic-bezier(.34,1.56,.64,1) backwards !important;
            -webkit-tap-highlight-color: transparent;
            isolation: isolate;
          }
          #tiflux-widget-app > button[data-secullum-launcher]::before {
            content: "";
            position: absolute;
            inset: 0;
            border-radius: 50%;
            background: rgba(59,130,246,.55);
            z-index: -1;
            pointer-events: none;
            animation: secullum-launcher-ring 9s ease-out 3s infinite;
          }
          #tiflux-widget-app > button[data-secullum-launcher]:hover {
            transform: scale(1.1) !important;
            filter: brightness(1.06) saturate(1.1);
            box-shadow:
              0 14px 34px rgba(37,99,235,.5),
              0 0 0 6px rgba(96,165,250,.22),
              inset 0 1px 1px rgba(255,255,255,.5) !important;
          }
          #tiflux-widget-app > button[data-secullum-launcher]:active {
            transform: scale(.93) !important;
            transition-duration: .25s !important;
          }
          #tiflux-widget-app > button[data-secullum-launcher]:focus-visible {
            outline: 3px solid rgba(147,197,253,.9) !important;
            outline-offset: 3px;
          }
          #tiflux-widget-app > button[data-secullum-launcher] > svg {
            animation: secullum-icon-in .7s cubic-bezier(.34,1.56,.64,1) backwards;
            filter: drop-shadow(0 1px 2px rgba(15,23,42,.25));
            transition: transform .6s cubic-bezier(.34,1.4,.64,1);
          }
          #tiflux-widget-app > button[data-secullum-launcher]:hover > svg {
            transform: scale(1.08) rotate(-6deg);
          }
          #tiflux-widget-app > button[data-secullum-launcher][data-secullum-open="true"] {
            animation: none !important;
          }
          #tiflux-widget-app > button[data-secullum-launcher][data-secullum-open="true"]::before {
            animation: none !important;
            opacity: 0;
          }

          #tiflux-widget-app > div {
            animation: secullum-panel-in .7s cubic-bezier(.22,1,.36,1) backwards;
            transform-origin: bottom right;
            border-radius: 16px;
            box-shadow: 0 18px 48px rgba(37,99,235,.18), 0 4px 14px rgba(15,23,42,.1);
          }

          [data-secullum-launcher-label] {
            animation: secullum-label-in .9s cubic-bezier(.22,1,.36,1) 1.4s backwards;
          }
          [data-secullum-launcher-label]::after {
            content: "";
            position: absolute;
            right: -5px;
            top: 50%;
            width: 10px;
            height: 10px;
            margin-top: -5px;
            background: #f8fbff;
            border-top: 1px solid rgba(37,99,235,.12);
            border-right: 1px solid rgba(37,99,235,.12);
            transform: rotate(45deg);
            border-radius: 0 3px 0 0;
          }
          [data-secullum-launcher-label]:hover {
            transform: translate(-3px,50%) scale(1.03) !important;
            box-shadow: 0 10px 24px rgba(37,99,235,.22) !important;
          }
          #tiflux-widget-app:has(+ [data-secullum-launcher-label]:hover) > button {
            transform: scale(1.05) !important;
          }
          [data-secullum-launcher-label] [data-secullum-launcher-close] {
            opacity: 0 !important;
            pointer-events: none !important;
            transform: scale(.8);
            transition: opacity .3s ease, transform .35s ease, background-color .3s ease;
          }
          [data-secullum-launcher-label]:hover [data-secullum-launcher-close],
          [data-secullum-launcher-close]:focus-visible {
            opacity: 1 !important;
            pointer-events: auto !important;
            transform: scale(1);
          }
          [data-secullum-launcher-close]:hover {
            background: #1d4ed8 !important;
            color: #ffffff !important;
          }

          #tiflux-widget-app > div button:not([data-secullum-launcher-close]),
          #tiflux-widget-app > div [role="button"],
          #tiflux-widget-app > div a {
            transition: filter .35s ease, scale .4s cubic-bezier(.34,1.4,.64,1), background-color .35s ease, border-color .35s ease, box-shadow .35s ease, opacity .35s ease;
          }
          #tiflux-widget-app > div button:not(:disabled):hover,
          #tiflux-widget-app > div [role="button"]:hover {
            filter: brightness(.96);
            scale: 1.03;
          }
          #tiflux-widget-app > div button:not(:disabled):active,
          #tiflux-widget-app > div [role="button"]:active {
            scale: .96;
          }
          #tiflux-widget-app > div input,
          #tiflux-widget-app > div textarea,
          #tiflux-widget-app > div [contenteditable] {
            transition: border-color .35s ease, box-shadow .35s ease, background-color .35s ease;
          }
          #tiflux-widget-app > div input:focus,
          #tiflux-widget-app > div textarea:focus,
          #tiflux-widget-app > div [contenteditable]:focus {
            box-shadow: 0 0 0 3px rgba(59,130,246,.2);
          }

          @media (prefers-reduced-motion: reduce) {
            #tiflux-widget-app *, [data-secullum-launcher-label],
            #tiflux-widget-app > button[data-secullum-launcher]::before {
              animation: none !important;
              transition-duration: .01ms !important;
            }
          }
        `;
        shadow.appendChild(style);
      }
      let observer;
      const syncLauncher = () => {
        observer?.disconnect();
        const currentButton = shadow.querySelector("#tiflux-widget-app > button");
        if (!currentButton) return;
        const isOpen = /fechar|close/i.test(currentButton.getAttribute("aria-label") || "");

        currentButton.dataset.secullumLauncher = "true";
        currentButton.title = isOpen ? "Recolher atendimento" : "Clique para falar com a nossa equipe";
        currentButton.style.setProperty("width", "60px", "important");
        currentButton.style.setProperty("height", "60px", "important");
        currentButton.style.setProperty("border-radius", "50%", "important");
        currentButton.dataset.secullumOpen = String(isOpen);
        currentButton.style.setProperty("overflow", "visible", "important");
        currentButton.style.setProperty("z-index", "2", "important");
        currentButton.querySelectorAll("svg, svg *").forEach((icon) => {
          icon.style.setProperty("color", "#ffffff", "important");
          icon.style.setProperty("stroke", "#ffffff", "important");
        });

        let label = shadow.querySelector("[data-secullum-launcher-label]");
        if (!label) {
          label = document.createElement("span");
          label.dataset.secullumLauncherLabel = "true";
          label.setAttribute("aria-hidden", "true");
          label.addEventListener("click", (event) => event.stopPropagation());
          shadow.appendChild(label);
        }
        let message = label.querySelector("[data-secullum-launcher-message]");
        if (!message) {
          label.textContent = "";
          const content = document.createElement("span");
          content.dataset.secullumLauncherContent = "true";
          content.style.cssText = "position:relative;display:inline-flex;align-items:center;";
          message = document.createElement("span");
          message.dataset.secullumLauncherMessage = "true";
          message.textContent = "Fale com a gente!";
          content.appendChild(message);

          const close = document.createElement("button");
          close.type = "button";
          close.dataset.secullumLauncherClose = "true";
          close.setAttribute("aria-label", "Fechar mensagem");
          close.textContent = "×";
          close.style.cssText = [
            "display:inline-flex",
            "align-items:center",
            "justify-content:center",
            "width:20px",
            "height:20px",
            "position:absolute",
            "left:-22px",
            "top:-15px",
            "margin:0",
            "padding:0",
            "border:1px solid rgba(255,255,255,.9)",
            "border-radius:50%",
            "background:#2563eb",
            "color:#ffffff",
            "font:400 17px/18px Arial,sans-serif",
            "cursor:pointer",
            "user-select:none",
            "pointer-events:none",
            "opacity:0",
            "transform:scale(.8)",
            "z-index:3",
            "box-shadow:0 2px 6px rgba(15,23,42,.14)",
            "transition:opacity .3s ease, transform .35s ease, background-color .3s ease",
          ].join(";");
          close.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            label.dataset.secullumDismissed = "true";
            label.style.setProperty("opacity", "0", "important");
            label.style.setProperty("visibility", "hidden", "important");
          });
          content.appendChild(close);
          label.appendChild(content);
        }
        const dismissed = label.dataset.secullumDismissed === "true" || window.__SecullumLauncherMoved === true;
        label.style.cssText = [
          "position:fixed",
          "left:auto",
          "top:auto",
          "max-width:calc(100vw - 110px)",
          `transform:translate(${isOpen ? "4px" : "0"},50%)`,
          "transition:opacity .6s cubic-bezier(.22,.61,.36,1), transform .6s cubic-bezier(.22,1,.36,1), box-shadow .45s ease, visibility .6s ease",
          "padding:10px 16px",
          "border-radius:16px",
          "background:linear-gradient(180deg,#ffffff 0%,#f8fbff 100%)",
          "color:#1f2937",
          "font:500 13.5px/1 system-ui,-apple-system,Segoe UI,Roboto,Arial,sans-serif",
          "font-weight:500",
          "letter-spacing:.1px",
          "white-space:nowrap",
          "user-select:none",
          "display:inline-flex",
          "align-items:center",
          "border:1px solid rgba(37,99,235,.1)",
          "box-shadow:0 8px 22px rgba(37,99,235,.16), 0 2px 6px rgba(15,23,42,.08)",
          "pointer-events:auto",
          "z-index:10000",
          "will-change:opacity,transform",
          `opacity:${isOpen || dismissed ? "0" : "1"}`,
          `visibility:${isOpen || dismissed ? "hidden" : "visible"}`,
        ].join(";");
        // Usa os valores de layout (right/bottom), que não mudam com transform/animação do botão.
        const placeLabel = () => {
          const btn = shadow.querySelector("#tiflux-widget-app > button") || currentButton;
          const cs = getComputedStyle(btn);
          const right = parseFloat(cs.right) || 24;
          const bottom = parseFloat(cs.bottom) || 24;
          const size = btn.offsetWidth || 60;
          label.style.setProperty("right", `${right + size + 12}px`, "important");
          label.style.setProperty("bottom", `${bottom + (btn.offsetHeight || size) / 2}px`, "important");
        };
        placeLabel();

        label.dataset.secullumOpen = String(isOpen);

        if (!label._secullumRotationTimer) {
          const messages = [
            "Precisa de ajuda?",
            "Tem alguma dúvida?",
            "Fale com a gente!",
            "Estamos aqui para ajudar!",
          ];
          let messageIndex = 0;
          label._secullumRotationTimer = setInterval(() => {
            placeLabel();
            if (!label.isConnected) {
              clearInterval(label._secullumRotationTimer);
              return;
            }
            if (/fechar|close/i.test(currentButton.getAttribute("aria-label") || "")) return;
            const fadeOut = message.animate([{ opacity: "1" }, { opacity: "0" }], {
              duration: 400,
              easing: "ease",
              fill: "forwards",
            });
            fadeOut.onfinish = () => {
              messageIndex = (messageIndex + 1) % messages.length;
              message.textContent = messages[messageIndex];
              message.animate([{ opacity: "0" }, { opacity: "1" }], {
                duration: 400,
                easing: "ease",
                fill: "forwards",
              });
            };
          }, 10000);
        }

        observer?.observe(shadow, {
          childList: true,
          subtree: true,
          attributes: true,
          attributeFilter: ["style", "class", "aria-label"],
        });
      };

      observer = new MutationObserver((mutations) => {
        const currentLabel = shadow.querySelector("[data-secullum-launcher-label]");
        if (currentLabel && mutations.every(({ target }) => currentLabel === target || currentLabel.contains(target))) return;
        syncLauncher();
      });
      observer.observe(shadow, {
        childList: true,
        subtree: true,
        attributes: true,
        attributeFilter: ["style", "class", "aria-label"],
      });
      syncLauncher();
    }, 100);
  };

  // Anima a entrada de qualquer elemento novo dentro do painel (mensagens, listas, cartoes).
  // Usa translate/scale individuais, que nao conflitam com o transform inline do bundle.
  const initializeEnterAnimations = () => {
    const startedAt = Date.now();
    const wait = setInterval(() => {
      const shadow = document.querySelector("#tiflux-widget-root")?.shadowRoot;
      const app = shadow?.querySelector("#tiflux-widget-app");
      if (!app) {
        if (Date.now() - startedAt >= 30000) clearInterval(wait);
        return;
      }
      clearInterval(wait);
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      new MutationObserver((mutations) => {
        const fresh = [];
        for (const mutation of mutations) {
          for (const node of mutation.addedNodes) {
            if (node.nodeType !== 1 || node.matches("style, [data-secullum-launcher-label]")) continue;
            if (node.closest("[data-secullum-launcher-label], #tiflux-widget-app > button")) continue;
            if (!node.closest("#tiflux-widget-app > div") || node.parentElement === app) continue;
            fresh.push(node);
          }
        }
        // So anima o no mais externo de cada insercao, evitando animar filhos junto do pai.
        fresh.filter((node) => !fresh.some((other) => other !== node && other.contains(node))).forEach((node, index) => {
          node.animate(
            [{ opacity: 0, translate: "0 10px", scale: ".98" }, { opacity: 1, translate: "0 0", scale: "1" }],
            { duration: 600, delay: Math.min(index, 6) * 70, easing: "cubic-bezier(.22,1,.36,1)", fill: "backwards" },
          );
        });
      }).observe(app, { childList: true, subtree: true });
    }, 100);
  };

  // Bolinha arrastável (só no layout flutuante; desligue com data-drag="false").
  // - Dá pra largar a bolinha em qualquer lugar da tela; perto de um canto aparece um círculo pontilhado na posição
  //   padrão daquele canto e, ao soltar, ela encaixa (snap) nele. A posição fica guardada neste navegador.
  // - A janela do chat abre ao lado da bolinha (acima ou abaixo, onde couber mais) e é sempre limitada à tela.
  // Tudo é feito por estilos no DOM do widget (como o layout expandido): nada do bundle do Tiflux é alterado.
  const initializeDraggableLauncher = () => {
    const startedAt = Date.now();
    const wait = setInterval(() => {
      const shadow = document.querySelector("#tiflux-widget-root")?.shadowRoot;
      if (!shadow?.querySelector("#tiflux-widget-app > button")) {
        if (Date.now() - startedAt >= 30000) clearInterval(wait);
        return;
      }
      clearInterval(wait);
      try { setupDraggableLauncher(shadow); } catch (error) {
        console.error("[SecullumWidget] Bolinha arrastável indisponível; usando a posição padrão do Tiflux.", error);
      }
    }, 100);
  };

  const setupDraggableLauncher = (shadow) => {
    const config = window.TifluxWidgetConfig || {};
    const numberOr = (value, fallback) => (Number.isFinite(Number(value)) && value !== "" && value != null ? Number(value) : fallback);
    const MARGIN_X = numberOr(config.xOffset, DEFAULT_WIDGET_CONFIG.xOffset); // distância padrão da bolinha até a borda
    const MARGIN_Y = numberOr(config.yOffset, DEFAULT_WIDGET_CONFIG.yOffset);
    const EDGE = 8;            // folga mínima entre a janela/bolinha e a borda da tela
    const GAP = 10;            // espaço entre a bolinha e a janela
    const SNAP_DISTANCE = 120; // a que distância (px) do canto o encaixe é oferecido
    const MIN_PANEL_HEIGHT = 360;
    const CORNERS = ["tl", "tr", "bl", "br"];
    const storageKey = `@SecullumWidget:LauncherPos:${config.token || DEFAULT_WIDGET_CONFIG.token}`;
    const clamp = (value, min, max) => Math.min(Math.max(value, min), Math.max(min, max));

    // Posição: canto encaixado ("br" = padrão do Tiflux) ou ponto livre (centro da bolinha em fração da tela).
    let pos = { corner: "br", cx: 1, cy: 1 };
    try {
      const saved = JSON.parse(window.localStorage.getItem(storageKey) || "null");
      if (saved && CORNERS.includes(saved.corner)) pos = { corner: saved.corner, cx: 1, cy: 1 };
      else if (saved && !saved.corner && Number.isFinite(saved.cx) && Number.isFinite(saved.cy)) pos = { corner: null, cx: saved.cx, cy: saved.cy };
    } catch {}
    const savePos = () => { try { window.localStorage.setItem(storageKey, JSON.stringify(pos)); } catch {} };

    const getButton = () => shadow.querySelector("#tiflux-widget-app > button");
    const getPanel = () => shadow.querySelector("#tiflux-widget-app > div");
    const isOpen = () => /fechar|close/i.test(getButton()?.getAttribute("aria-label") || "");
    const viewport = () => ({ w: document.documentElement.clientWidth || window.innerWidth, h: window.innerHeight });
    const cornerPoint = (corner, size, v) => ({
      left: corner.endsWith("l") ? MARGIN_X : v.w - MARGIN_X - size,
      top: corner.startsWith("t") ? MARGIN_Y : v.h - MARGIN_Y - size,
    });
    const resolvePoint = (size, v) => pos.corner
      ? cornerPoint(pos.corner, size, v)
      : { left: clamp(pos.cx * v.w - size / 2, EDGE, v.w - size - EDGE), top: clamp(pos.cy * v.h - size / 2, EDGE, v.h - size - EDGE) };

    // Só escreve quando o valor muda: evita laço com os outros observadores que também mexem nesses estilos.
    const setStyle = (element, property, value) => {
      if (element.style.getPropertyValue(property) === value && element.style.getPropertyPriority(property) === "important") return;
      element.style.setProperty(property, value, "important");
    };

    // Estilo do cursor e do círculo pontilhado (dentro da ShadowRoot, para não vazar para a página).
    const style = document.createElement("style");
    style.dataset.secullumDragStyle = "true";
    style.textContent = `
      #tiflux-widget-app > button { cursor: grab; touch-action: none; user-select: none; -webkit-user-select: none; }
      #tiflux-widget-app > button[data-secullum-dragging="true"] { cursor: grabbing; }
    `;
    shadow.appendChild(style);
    const ghost = document.createElement("div");
    ghost.dataset.secullumGhost = "true";
    ghost.setAttribute("aria-hidden", "true");
    ghost.style.cssText = "position:fixed;box-sizing:border-box;border:2px dotted rgba(37,99,235,.8);border-radius:50%;background:rgba(37,99,235,.07);pointer-events:none;z-index:9997;opacity:0;transform:scale(.8);transition:opacity .2s ease,transform .3s cubic-bezier(.22,1,.36,1);";
    shadow.appendChild(ghost);
    const showGhost = (target, size) => {
      if (target) {
        ghost.style.left = `${target.left}px`;
        ghost.style.top = `${target.top}px`;
        ghost.style.width = ghost.style.height = `${size}px`;
      }
      ghost.style.opacity = target ? "1" : "0";
      ghost.style.transform = target ? "scale(1)" : "scale(.8)";
    };

    let observer;
    let dragPoint = null; // posição da bolinha enquanto é arrastada
    let lastPlacement = null;

    // Abre a janela junto da bolinha, sempre inteira dentro da tela.
    const placePanel = (left, top, size) => {
      const panel = getPanel();
      if (!panel || !isOpen()) return;
      const v = viewport();
      const above = top - GAP - EDGE;
      const below = v.h - (top + size) - GAP - EDGE;
      const placeAbove = above >= below;
      let available = Math.max(above, below);
      const overlap = available < MIN_PANEL_HEIGHT; // bolinha no meio da tela: a janela ocupa a altura toda
      if (overlap) available = v.h - EDGE * 2;
      setStyle(panel, "max-width", `${v.w - EDGE * 2}px`);
      setStyle(panel, "max-height", `${available}px`);
      const wide = panel.getBoundingClientRect().width > 420; // modo ampliado do Tiflux ocupa a altura toda
      setStyle(panel, "height", `${wide || overlap ? available : Math.min(600, available)}px`);
      const panelWidth = panel.getBoundingClientRect().width;
      const alignRight = left + size / 2 > v.w / 2;
      setStyle(panel, "left", `${clamp(alignRight ? left + size - panelWidth : left, EDGE, v.w - panelWidth - EDGE)}px`);
      setStyle(panel, "right", "auto");
      if (overlap) {
        setStyle(panel, "top", `${EDGE}px`);
        setStyle(panel, "bottom", "auto");
      } else if (placeAbove) {
        setStyle(panel, "bottom", `${v.h - top + GAP}px`);
        setStyle(panel, "top", "auto");
      } else {
        setStyle(panel, "top", `${top + size + GAP}px`);
        setStyle(panel, "bottom", "auto");
      }
      setStyle(panel, "transform-origin", `${placeAbove || overlap ? "bottom" : "top"} ${alignRight ? "right" : "left"}`);
    };

    const apply = () => {
      const button = getButton();
      if (!button) return;
      observer?.disconnect();
      try {
        const size = button.offsetWidth || 60;
        const v = viewport();
        const point = dragPoint || resolvePoint(size, v);
        lastPlacement = point;
        setStyle(button, "left", `${point.left}px`);
        setStyle(button, "top", `${point.top}px`);
        setStyle(button, "right", "auto");
        setStyle(button, "bottom", "auto");
        // O aviso "Fale com a gente!" só combina com a posição padrão (canto inferior direito).
        window.__SecullumLauncherMoved = pos.corner !== "br";
        placePanel(point.left, point.top, size);
      } finally {
        observer?.observe(shadow, { childList: true, subtree: true, attributes: true, attributeFilter: ["style", "class", "aria-label"] });
      }
    };

    observer = new MutationObserver(apply);
    window.addEventListener("resize", apply);
    window.visualViewport?.addEventListener("resize", apply);

    // Arrastar: um movimento de pelo menos 6 px vira arrasto; antes disso continua sendo um clique normal.
    let drag = null;
    let suppressClick = false;
    const launcherFrom = (event) => event.target?.closest?.("#tiflux-widget-app > button") || null;
    shadow.addEventListener("pointerdown", (event) => {
      const button = launcherFrom(event);
      if (!button || (event.pointerType === "mouse" && event.button !== 0)) return;
      const rect = button.getBoundingClientRect();
      drag = { id: event.pointerId, startX: event.clientX, startY: event.clientY, offsetX: event.clientX - rect.left, offsetY: event.clientY - rect.top, size: rect.width || 60, from: { left: rect.left, top: rect.top }, moved: false, near: null, button };
      try { button.setPointerCapture(event.pointerId); } catch {}
    });
    shadow.addEventListener("pointermove", (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      if (!drag.moved) {
        if (Math.hypot(event.clientX - drag.startX, event.clientY - drag.startY) < 6) return;
        drag.moved = true;
        drag.button.dataset.secullumDragging = "true";
      }
      const v = viewport();
      dragPoint = {
        left: clamp(event.clientX - drag.offsetX, EDGE, v.w - drag.size - EDGE),
        top: clamp(event.clientY - drag.offsetY, EDGE, v.h - drag.size - EDGE),
      };
      // Canto mais próximo dentro do alcance do encaixe: mostra o círculo pontilhado nele.
      let best = null;
      for (const corner of CORNERS) {
        const target = cornerPoint(corner, drag.size, v);
        const distance = Math.hypot(target.left - dragPoint.left, target.top - dragPoint.top);
        if (distance <= SNAP_DISTANCE && (!best || distance < best.distance)) best = { corner, target, distance };
      }
      drag.near = best;
      showGhost(best?.target || null, drag.size);
      apply();
    });
    const endDrag = (event) => {
      if (!drag || event.pointerId !== drag.id) return;
      const finished = drag;
      drag = null;
      try { finished.button.releasePointerCapture(event.pointerId); } catch {}
      delete finished.button.dataset.secullumDragging;
      showGhost(null, finished.size);
      if (!finished.moved) return;
      suppressClick = true; // o clique que o navegador dispara ao soltar não deve abrir/fechar o chat
      setTimeout(() => { suppressClick = false; }, 60);
      const v = viewport();
      const drop = dragPoint; // onde a bolinha foi solta (antes do encaixe)
      if (event.type === "pointercancel" || !drop) {
        // arrasto cancelado: volta para a posição que valia antes
      } else if (finished.near) {
        pos = { corner: finished.near.corner, cx: 1, cy: 1 };
      } else {
        pos = { corner: null, cx: (drop.left + finished.size / 2) / v.w, cy: (drop.top + finished.size / 2) / v.h };
      }
      dragPoint = null;
      savePos();
      apply();
      const to = lastPlacement;
      if (drop && to && finished.near && !window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
        // anima o encaixe: da posição solta até o canto
        finished.button.animate(
          [{ translate: `${drop.left - to.left}px ${drop.top - to.top}px` }, { translate: "0 0" }],
          { duration: 240, easing: "cubic-bezier(.22,1,.36,1)" },
        );
      }
    };
    shadow.addEventListener("pointerup", endDrag);
    shadow.addEventListener("pointercancel", endDrag);
    // Captura o clique antes do React (que escuta mais acima, na raiz) para o arrasto não abrir/fechar o chat.
    shadow.addEventListener("click", (event) => {
      if (suppressClick && launcherFrom(event)) {
        event.stopPropagation();
        event.preventDefault();
        suppressClick = false;
      }
    }, true);

    apply();
  };

  // Configura o chat.
  // Retoques de visual (30/12): só uma folha de estilo dentro do widget; nada do bundle do Tiflux é alterado e não
  // há código rodando depois. Se o Tiflux mudar o HTML, o seletor deixa de casar e fica o visual deles, sem quebrar.
  // Desligue com data-estilo="false" na tag do script.
  const initializeStyle = () => {
    const startedAt = Date.now();
    const wait = setInterval(() => {
      const shadow = document.querySelector("#tiflux-widget-root")?.shadowRoot;
      if (!shadow?.querySelector("#tiflux-widget-app")) {
        if (Date.now() - startedAt >= 30000) clearInterval(wait);
        return;
      }
      clearInterval(wait);
      const style = document.createElement("style");
      style.dataset.secullumEstilo = "true";
      const painel = '#tiflux-widget-app > div:has(button[aria-label="Fechar"])';
      style.textContent = `
        ${painel} {
          border-radius: 16px !important;
          box-shadow: 0 18px 48px rgba(15,23,42,.18), 0 2px 8px rgba(15,23,42,.08), 0 0 0 1px rgba(15,23,42,.06) !important;
        }
        ${painel} > div:first-child { background: linear-gradient(180deg, #f3f7ff 0%, #ffffff 100%) !important; }
        ${painel} button[aria-label="Expandir"]:hover,
        ${painel} button[aria-label="Fechar"]:hover { background: rgba(15,23,42,.07) !important; color: #475569 !important; }
        ${painel} [style*="border-radius: 8px 8px 2px"] {
          border-radius: 14px 14px 4px 14px !important;
          background-image: linear-gradient(145deg, rgba(255,255,255,.12), rgba(15,23,42,.08));
          box-shadow: 0 1px 2px rgba(15,23,42,.14);
        }
        ${painel} [style*="border-radius: 2px 8px 8px"] {
          border-radius: 4px 14px 14px 14px !important;
          box-shadow: 0 1px 2px rgba(15,23,42,.07);
        }
        ${painel} [contenteditable="true"] { border-radius: 12px !important; transition: border-color .15s, box-shadow .15s; }
        ${painel} [contenteditable="true"]:focus { border-color: #93b4f8 !important; box-shadow: 0 0 0 3px rgba(37,99,235,.14) !important; }
        ${painel} button[type="button"][style*="border-radius: 3px"] { border-color: transparent !important; border-radius: 6px !important; }
        ${painel} button[type="button"][style*="border-radius: 3px"]:hover { background: #eef2f8 !important; }
        ${painel} * { scrollbar-width: thin; scrollbar-color: #cbd5e1 transparent; }
        /* link comprido: quebra dentro do balão em vez de passar da janela */
        ${painel} .secullum-link-card summary { flex-wrap: wrap !important; }
        ${painel} .secullum-link-card summary a { white-space: normal !important; overflow-wrap: anywhere !important; }
      `;
      shadow.appendChild(style);
    }, 100);
  };

  const initialize = async () => {
    let layoutStyle;
    try {
      const previous = window.TifluxWidgetConfig || {};
      // Token: atributo data-token > configuração global existente > valor padrão.
      // As demais configurações globais também prevalecem sobre os padrões.
      const token = options.token || previous.token || DEFAULT_WIDGET_CONFIG.token;
      // Spread (`...`) combina padrões e configurações do site; as propriedades à direita
      // substituem as anteriores, por isso `token` calculado é aplicado no final.
      window.TifluxWidgetConfig = {
        ...DEFAULT_WIDGET_CONFIG,
        ...previous,
        token,
        identify: previous.identify === undefined ? DEFAULT_WIDGET_CONFIG.identify : previous.identify,
      };
      if (options.open === "true") {
        // O widget usa esta chave no armazenamento local para abrir já expandido.
        try { localStorage.setItem(`@TifluxWidget:IsOpen:${token}`, "true"); } catch {}
      }
      if (ENABLE_EXTENSIONS && options.layout === "expanded") {
        // Evita um breve flash do widget flutuante antes de aplicar o layout expandido.
        layoutStyle = document.createElement("style");
        layoutStyle.textContent = "#tiflux-widget-root { visibility: hidden !important; }";
        document.head.appendChild(layoutStyle);
      }
      // `await` garante que a API global exista antes de chamar identify() ou init().
      await loadTifluxWidget();
      if (!document.querySelector("#tiflux-widget-root")) {
        // Inicializa somente quando o Tiflux ainda não inseriu sua raiz na página.
        if (window.TifluxWidgetConfig.identify) window.TifluxWidget.identify(window.TifluxWidgetConfig.identify);
        window.TifluxWidget.init(window.TifluxWidgetConfig);
      }
      if (ENABLE_EXTENSIONS) {
        if (options.layout === "expanded") initializeExpandedLayout(layoutStyle);
        initializeFloatingLauncher();
        if (options.layout !== "expanded" && options.drag !== "false") initializeDraggableLauncher();
        initializeEnterAnimations();
        if (options.estilo !== "false") initializeStyle();
      }
      // Coloca um símbolo discreto no centro da borda superior do painel do widget.
      const addLocalMarker = ENABLE_EXTENSIONS && setInterval(() => {
        const root = document.querySelector("#tiflux-widget-root");
        const panel = root?.shadowRoot?.querySelector("#tiflux-widget-app > div");
        if (!panel) return;
        clearInterval(addLocalMarker);
        if (panel.querySelector("[data-secullum-local-marker]")) return;
        const marker = document.createElement("span");
        marker.dataset.secullumLocalMarker = "true";
        marker.textContent = "✦";
        marker.title = "Widget pela integração local";
        marker.setAttribute("aria-label", "Widget pela integração local");
        marker.style.cssText = "position:absolute;top:2px;left:50%;transform:translateX(-50%);z-index:10;color:#64748b;font:12px/14px Arial,sans-serif;opacity:.65;pointer-events:none;";
        panel.appendChild(marker);
      }, 100);
      state.initialized = true;
    } catch (error) {
      // O catch impede rejeição não tratada e deixa o próximo carregamento livre para tentar de novo.
      layoutStyle?.remove();
      delete window.__SecullumWidget;
      console.error("[SecullumWidget]", error.message);
    }
  };

  // Só inicia quando o DOM está disponível, inclusive se o script carregar após esse evento.
  const iniciaAntigo = () => {
    instalaInjecoes();
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", () => initialize(), { once: true });
    } else {
      initialize();
    }
  };
  // 01/12 (dono: "no Tecnoponto, o widget só aparece depois de passar do login"): na tela de entrada o sistema (Flutter)
  // não chama a API; o widget espera a 1ª chamada pra api…tecnopontonuvem.com (o mesmo critério da extensão pra
  // reconhecer a tela de login). Em outro site (Secullum, que já abre logado) segue na hora.
  const ehApiDoSistema = (url) => {
    try { const h = new URL(url).hostname.toLowerCase(); return /(^|\.)tecnopontonuvem\.com$/.test(h) && !h.startsWith("web."); } catch { return false; }
  };
  const esperaLogin = () => new Promise((pronto) => {
    if (!/(^|\.)tecnopontonuvem\.com$/i.test(window.location.hostname) || options.esperaLogin === "false") return pronto();
    let feito = false, obs = null;
    const fim = () => { if (feito) return; feito = true; try { obs && obs.disconnect(); } catch {} pronto(); };
    try {
      // a tentativa de login já é 1 consulta (e senha errada, 1 ou 2): logado = 3 consultas diferentes ou mais
      const vistas = new Set();
      const conta = (lista) => { for (const e of lista) if (ehApiDoSistema(e.name)) vistas.add(e.name.split("?")[0]); if (vistas.size >= 3) { logado = true; fim(); } };
      conta(performance.getEntriesByType("resource"));
      if (feito) return;
      obs = new PerformanceObserver((lista) => conta(lista.getEntries()));
      obs.observe({ type: "resource", buffered: true });
    } catch { fim(); }   // navegador sem esse recurso: não esconde o chat
  });
  esperaLogin().then(sorteiaWidget).then((r) => {
    window.__BiaWidgetSorteio = r;
    if (r.qual === "novo") {
      delete window.__SecullumWidget;   // o antigo não roda nesta página
      carregaNovo(() => { avisaVisto("antigo", false, "falha_novo"); window.__SecullumWidget = state; iniciaAntigo(); });
    } else {
      iniciaAntigo();
    }
    avisaVisto(r.qual, r.pessoa, r.motivo);
  }, () => iniciaAntigo());
})();
