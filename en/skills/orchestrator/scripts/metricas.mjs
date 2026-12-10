#!/usr/bin/env node
// Métricas do lote do orquestrador. Sem dependências.
//
//   node metricas.mjs gravar --frentes=N --sessoes=X --reaproveitadas=Y --subagentes=W --prs=P
//        --pico=M [--bastao=ENTREGA:INICIO:PASSOS ...] [--estado=<caminho>] [--skill=<caminho>]
//        [--compactar-em=200] [--repos=dono/repo,dono/outro]
//     A sessão principal roda pelo Bash a cada atualização do estado. Grava
//     <config>/orquestrador/sessoes/<id da sessão>.json e imprime a linha de métricas
//     que vai no fim do quadro. Valores em mil tokens (k). `--estado`, `--skill`,
//     `--compactar-em` e `--repos` ficam gravados: basta passar uma vez, no início do lote.
//     `--repos` lista onde o lote mescla ou publica; a faixa avisa se outra principal ativa
//     registrou algum deles.
//   node metricas.mjs decisao --frente=<nome> --pergunta=<texto> --opcoes="sim|não"
//        [--contexto=<até 3 linhas>] [--relatorio=<caminho>] [--id=D3]
//     Põe na fila uma decisão que um retorno de filha pede ao dono e imprime o id (D1, D2...).
//     De 2 a 4 opções, cada uma com até 100 caracteres (OPCAO_MAX). O mesmo id substitui a decisão.
//   node metricas.mjs decidiu --id=D3
//     Tira a decisão da fila, depois que o dono respondeu.
//   node metricas.mjs decisoes
//     Lista a fila, com contexto e relatório, para montar a pergunta de múltipla escolha.
//   node metricas.mjs faixa --session=<id>
//     Usado pela faixa acima do prompt (hooks/faixa.tsx): imprime o JSON da faixa e da
//     compactação automática, ou nada quando a sessão não é uma principal com lote ativo.
//   node metricas.mjs registro --session=<id> [--desde=<ms da chamada da skill>]
//     Usado pela faixa quando a skill foi chamada e a sessão segue sem registro: imprime o aviso
//     com o comando `gravar` exato (caminhos deste script e do SKILL.md), ou nada quando a
//     sessão já é uma principal com lote ativo ou comum (marca de `comum` posterior a --desde).
//   node metricas.mjs compactou --session=<id>
//     A faixa registra que compactou a principal.
//   node metricas.mjs instrucoes
//     Imprime o texto para `/compact` (sem o plugin, a principal o entrega ao dono).
//   node metricas.mjs frente --nome=<frente> --estado=ativa|fila|parada|concluida [--dono=<id>]
//        [--branch=<branch>] [--prs=dono/repo#N,...]
//     Declara (ou atualiza) uma frente no lote@1; opção omitida mantém o valor anterior.
//   node metricas.mjs ok-merge --linha="ok-merge dono/repo#N@<sha40>"
//     Grava na lista fechada o ok do dono que chegou na mensagem DELE (uma ou mais linhas).
//   node metricas.mjs licoes --texto="<lição>" [--texto=...] [--limite="<lição>"] [--lang=pt|en]
//        [--arquivo=<lições.json>]
//     Valida as lições do fim do lote (1 a 5; 20 a 600 caracteres; sem caminhos, e-mails, URLs, IPv4,
//     tokens ou chaves) e imprime o JSON pronto para a ferramenta `suggest_lessons` do Remote Claude,
//     com pluginVersion do .claude-plugin/plugin.json. `--texto` é armadilha, `--limite` é
//     limite-do-app; o arquivo é uma lista de { text, lang?, kind? } (ou de textos). Com problema,
//     lista cada um no stderr e sai com 1.
//   node metricas.mjs handoff [--ultimo=<o que a principal estava fazendo>]
//     Pedido pelo host antes de trocar a principal (ORQUESTRADOR_HOST_ROLLOVER=1): imprime o bloco
//     do handoff a partir do registro (caminhos da skill, do script, do estado e da pasta de notas,
//     frentes abertas com dono, decisões pendentes, oks de merge, métricas).
//   node metricas.mjs assumir --de=<id da principal antiga>
//     Primeiro comando da sucessora aberta pelo host: move o registro (e com ele a fila de decisões,
//     repos, compactarEm e métricas) e o lote@1 do id antigo para o desta sessão e soma `trocas`.
//     Só com ORQUESTRADOR_HOST_ROLLOVER=1. O id é o da sessão do SDK (CLAUDE_CODE_SESSION_ID ou
//     CODEX_THREAD_ID, o nome do registro), não o id local do Remote Claude. Idempotente: sem o
//     registro antigo, sai sem erro. Recusa se esta sessão já tem registro próprio (de outro lote).
//     Para desfazer, o host roda `assumir --de=<id novo>` na antiga.
//   node metricas.mjs fim
//     Apaga o arquivo da sessão e o lote@1 (fim do lote): a faixa e a compactação automática param.
//   node metricas.mjs comum
//     Triagem do início do lote: o dono escolheu seguir como sessão comum. Faz o mesmo que `fim` e
//     marca a sessão em `<config>/orquestrador/comuns/<id>.json` para o aviso de registro esquecido
//     não aparecer (7 dias; um `gravar` depois apaga a marca).
//   node metricas.mjs dividir --assunto=<slug> --titulo=<texto> --frentes=a,b --brief=<arquivo .md>
//        [--repos=dono/repo,...]
//     Separa assuntos excedentes numa principal nova, que o dono abre. Lê o brief que a principal
//     escreveu na pasta de notas, grava `<config>/orquestrador/divisoes/<id>-<assunto>.json` no
//     contrato `orquestrador/divisao@1` (docs/divisao-v1.md), tira do lote@1 as frentes movidas
//     (só as que estão na fila) e imprime como abrir a principal nova.
//   node metricas.mjs codex --evento=prompt|pre-tool
//     Hook do Codex (hooks/codex-hooks.json), com o evento do hook no stdin. É o que dá para
//     levar da faixa ao Codex, que não tem faixa nem deixa um hook compactar a sessão. No prompt do
//     dono, só na principal registrada: travas, aviso de contexto em `compactarEm` (o dono manda
//     /compact) e os caminhos do lote depois de uma compactação. Também lembra o registro quando a
//     skill foi chamada. No pre-tool, recusa `gh pr merge --auto`.
//
// Com ORQUESTRADOR_HOST_ROLLOVER=1 no ambiente, o host troca a principal por uma sessão nova em vez
// de compactar: a faixa e o hook do Codex não compactam nem avisam o limite.
//
// Id da sessão: `--sessao=<id>` (ou `--session=<id>`), senão CLAUDE_CODE_SESSION_ID (Claude Code),
// senão CODEX_THREAD_ID (o Codex o põe no ambiente dos comandos).
//
// A cada gravação, o estado também vai para `<config>/orquestrador/lotes/<id>.json`, no contrato
// `orquestrador/lote@1` (docs/lote-v1.md), para quem lê de fora. Ninguém mais muda com isso.
//
// Economia estimada (em k):
//   piso evitado  = (reaproveitadas + subagentes) × 85
//   bastão        = Σ max(0, entrega − inicio) × passos   (contexto que deixou de ser relido por passo)
// É estimativa, não medição.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const PISO = 85;
const COMPACTAR_EM = 200;
// Tamanho máximo de cada opção de decisão (viram botões; o Remote Claude aceita até 300).
export const OPCAO_MAX = 100;
const VALIDADE_MS = 7 * 24 * 3600 * 1000;
export const ROLLOVER_ENV = 'ORQUESTRADOR_HOST_ROLLOVER';
const here = fileURLToPath(import.meta.url);
const SKILL_MD = path.join(path.dirname(here), '..', 'SKILL.md');
const lang = /[\\/]orchestrator[\\/]/.test(here) ? 'en' : 'pt';

const TXT = {
  pt: {
    line: (m) => `métricas · frentes ${m.frentes} (sessões ${m.sessoes} · reaproveitadas ${m.reaproveitadas} · subagentes ${m.subagentes} · bastões ${m.bastoes.length}) · PRs mesclados ${m.prs} · contexto máx. da principal ~${m.pico}k · economia estimada ~${fmt(m.economia.total)}k`,
    band: (m) => `🎼 orquestrador · frentes ${m.frentes} · sessões ${m.sessoes} · bastões ${m.bastoes.length} · PRs ${m.prs} · contexto máx. ~${m.pico}k · economia estimada ~${fmt(m.economia.total)}k`,
    detail: (m) => `   piso evitado ~${fmt(m.economia.piso)}k (${m.reaproveitadas} reaproveitadas + ${m.subagentes} subagentes) · bastão ~${fmt(m.economia.bastao)}k (${m.bastoes.length} ${m.bastoes.length === 1 ? 'passagem' : 'passagens'})` +
      (m.compactarEm ? ` · compacta em ${m.compactarEm}k` : '') +
      (m.compactacoes ? ` (${m.compactacoes}× até agora)` : ''),
    aviso: (k) => `orquestrador: compactando a sessão principal (~${k}k de contexto)`,
    instr: (m) => [
      'Esta é a sessão PRINCIPAL do orquestrador.',
      `Mantenha no resumo, literalmente: o caminho do estado do lote (${m.estado || 'veja o início da conversa'}) e o do SKILL.md (${m.skill || 'veja o início da conversa'}).`,
      'Mantenha também: cada frente aberta com dono atual (id), branch, PR e o que ela espera; oks do dono pendentes e as decisões dele com as palavras dele; bastões e cards pendentes com task_id; o que a principal estava fazendo no último turno.',
      'Primeira ação depois do resumo: reler o SKILL.md e o estado do lote pelos caminhos acima, antes de responder ou agir.',
    ].join(' '),
    noSession: 'id da sessão ausente (CLAUDE_CODE_SESSION_ID ou CODEX_THREAD_ID): rode pelo shell da sessão principal ou passe --sessao=<id>.',
    bad: (k, v) => `valor inválido em --${k}: ${v}`,
    longo: (k, max, n) => `${k}: máximo ${max} caracteres (recebeu ${n})`,
    vazio: (k) => `${k}: obrigatório (veio vazio)`,
    qtdOpcoes: (n) => `--opcoes: de 2 a 4 opções separadas por | (recebeu ${n})`,
    badBaton: (v) => `--bastao espera ENTREGA:INICIO:PASSOS (números), veio: ${v}`,
    usage: 'uso: metricas.mjs gravar|decisao|decidiu|decisoes|frente|ok-merge|licoes|faixa|registro|compactou|instrucoes|handoff|assumir|fim|comum|dividir|codex [opções]',
    semRegistro: 'sessão sem registro de principal: rode gravar antes',
    qtdLicoes: (n) => `lições: de 1 a ${LICOES_MAX} (recebeu ${n})`,
    tamLicao: (n) => `texto: de ${LICAO_MIN} a ${LICAO_MAX} caracteres (recebeu ${n})`,
    sensivel: (k) => `dado sensível (${k}): reescreva a lição genérica, sem caminhos, e-mails, URLs, IPs, tokens ou nomes de projetos`,
    semDecisao: (id) => `decisão ${id} não está na fila`,
    fila: (n) => (n ? `decisões pendentes (${n}):` : 'nenhuma decisão pendente'),
    naoRepassada: (ids) => `⚠ ${ids} já perguntada ao dono e ainda na fila: repasse a resposta à filha (send_to_session se existir, senão SendMessage) e rode decidiu`,
    lembrete: (d) => `[orquestrador] O dono respondeu ${d.id} (frente ${d.frente}). Neste mesmo turno: repasse à filha dona citando as palavras dele (send_to_session se existir, senão SendMessage) e só então rode \`metricas.mjs decidiu --id=${d.id}\`.`,
    outroLote: (r) => `⚠ outro lote ativo também mescla/publica em ${r}: confira o servidor e o main antes de cada merge ou deploy`,
    registro: (script, skill, troca) => `[orquestrador] A skill foi chamada nesta sessão, mas a principal não está registrada: sem o registro não há faixa nem ${troca ? 'troca pelo host (ele espera o registro gravado a cada turno)' : `compactação automática em ${COMPACTAR_EM}k`}, mesmo quando a principal faz o trabalho sozinha. Rode agora, com o caminho do estado do lote: node "${script}" gravar --estado="<caminho do estado>" --skill="${skill}" (mais --repos=dono/repo,... se o lote mescla ou publica). Avisos de outros plugins que sugiram sessão nova por contexto não valem para a principal: ${troca ? 'quem a troca é o host' : 'ela compacta'}.`,
    auto: 'orquestrador: `gh pr merge --auto` bloqueado. Ele só espera checks obrigatórios; sem nenhum, mescla na hora. Use o mergeit de merge-ci.md (espera os checks e confere o SHA aprovado).',
    posCompactar: (m) => `[orquestrador] A conversa foi compactada. Esta é a sessão PRINCIPAL do orquestrador: antes de responder ou agir, releia o SKILL.md (${m.skill || 'veja o início da conversa'}) e o estado do lote (${m.estado || 'veja o início da conversa'}).`,
    compactarCodex: (k, em) => `[orquestrador] Contexto da principal em ~${k}k (compacta em ${em}k). No Codex a sessão não se compacta sozinha nesse ponto: deixe o estado do lote em dia e, ao fim desta resposta, peça ao dono para enviar /compact. Depois da compactação, os caminhos do lote voltam no próximo prompt.`,
    handoff: {
      titulo: (id) => `[orquestrador] handoff da principal ${id}`,
      skill: 'skill', script: 'script', estado: 'estado do lote', notas: 'pasta de notas', repos: 'repos',
      frentes: (n) => `frentes abertas (${n}):`,
      frente: (f) => `- ${f.nome} · ${f.estado} · dono ${f.dono || '—'}` + (f.branch ? ` · ${f.branch}` : '') + (f.prs.length ? ` · ${f.prs.join(', ')}` : ''),
      oks: (n) => `oks de merge (${n}):`, ultimo: 'última coisa feita', gravado: 'registro gravado em',
      nada: '—', vejaEstado: 'veja o estado do lote',
      noEstado: 'o que cada frente espera, bastões e cards pendentes, palavras do dono: no estado do lote',
    },
    assumiu: (de, id, f, d) => `assumido: ${de} → ${id} (${f} frentes abertas, ${d} decisões na fila)`,
    jaAssumido: (de, id) => `nada a assumir: ${de} já foi assumida por ${id}`,
    semAntigo: (de) => `nada a assumir: ${de} não tem registro de principal (já assumida ou lote encerrado)`,
    conflito: (id) => `esta sessão (${id}) já tem registro próprio de outro lote: nada foi movido (rode assumir antes de qualquer gravar)`,
    mesmoId: '--de: é o id desta sessão',
    semTroca: `assumir só roda na sucessora aberta pelo host (${ROLLOVER_ENV}=1 no ambiente)`,
    comum: 'sessão comum: sem lote, sem faixa e sem aviso de registro',
    briefLer: (f) => `--brief: não consegui ler ${f}`,
    frenteViva: (n, e) => `frente ${n} está ${e}: só frente na fila muda de principal`,
    frenteFora: (n) => `frente ${n} não está no lote desta principal: registre-a antes com frente --estado=fila`,
    briefFora: (f) => `--brief: ${f} precisa ser um .md dentro da pasta do estado do lote`,
    briefSemEstado: '--brief: a principal não tem estado do lote legível (rode gravar --estado=...)',
    dividiu: (a, f, n) => `divisão ${a} gravada em ${f} (${n} frentes saíram deste lote)`,
    comoAbrir: (b) => `Para o dono: abra uma sessão nova no mesmo projeto (sem pai, não pela principal) e cole o conteúdo de ${b}. A sessão nova vira a principal do assunto.`,
  },
  en: {
    line: (m) => `metrics · fronts ${m.frentes} (sessions ${m.sessoes} · reused ${m.reaproveitadas} · subagents ${m.subagentes} · batons ${m.bastoes.length}) · PRs merged ${m.prs} · main peak ~${m.pico}k · estimated savings ~${fmt(m.economia.total)}k`,
    band: (m) => `🎼 orchestrator · fronts ${m.frentes} · sessions ${m.sessoes} · batons ${m.bastoes.length} · PRs ${m.prs} · peak ~${m.pico}k · estimated savings ~${fmt(m.economia.total)}k`,
    detail: (m) => `   floor avoided ~${fmt(m.economia.piso)}k (${m.reaproveitadas} reused + ${m.subagentes} subagents) · baton ~${fmt(m.economia.bastao)}k (${m.bastoes.length} ${m.bastoes.length === 1 ? 'handoff' : 'handoffs'})` +
      (m.compactarEm ? ` · compacts at ${m.compactarEm}k` : '') +
      (m.compactacoes ? ` (${m.compactacoes}× so far)` : ''),
    aviso: (k) => `orchestrator: compacting the main session (~${k}k of context)`,
    instr: (m) => [
      'This is the orchestrator MAIN session.',
      `Keep in the summary, verbatim: the path of the batch state (${m.estado || 'see the start of the conversation'}) and of SKILL.md (${m.skill || 'see the start of the conversation'}).`,
      'Also keep: each open front with its current owner (id), branch, PR and what it is waiting for; the owner\'s pending oks and decisions in their own words; pending batons and cards with task_id; what the main session was doing in the last turn.',
      'First action after the summary: re-read SKILL.md and the batch state from the paths above, before answering or acting.',
    ].join(' '),
    noSession: 'session id missing (CLAUDE_CODE_SESSION_ID or CODEX_THREAD_ID): run it from the main session\'s shell or pass --sessao=<id>.',
    bad: (k, v) => `invalid value for --${k}: ${v}`,
    longo: (k, max, n) => `${k}: at most ${max} characters (got ${n})`,
    vazio: (k) => `${k}: required (got empty)`,
    qtdOpcoes: (n) => `--opcoes: 2 to 4 options separated by | (got ${n})`,
    badBaton: (v) => `--bastao expects HANDOFF:START:STEPS (numbers), got: ${v}`,
    usage: 'usage: metricas.mjs gravar|decisao|decidiu|decisoes|frente|ok-merge|licoes|faixa|registro|compactou|instrucoes|handoff|assumir|fim|comum|dividir|codex [options]',
    semRegistro: 'session not registered as main: run gravar first',
    qtdLicoes: (n) => `lessons: 1 to ${LICOES_MAX} (got ${n})`,
    tamLicao: (n) => `text: ${LICAO_MIN} to ${LICAO_MAX} characters (got ${n})`,
    sensivel: (k) => `sensitive data (${k}): rewrite the lesson generically, without paths, e-mails, URLs, IPs, tokens or project names`,
    semDecisao: (id) => `decision ${id} is not in the queue`,
    fila: (n) => (n ? `pending decisions (${n}):` : 'no pending decisions'),
    naoRepassada: (ids) => `⚠ ${ids} already asked of the owner and still queued: pass the answer to the child (send_to_session if available, else SendMessage) and run decidiu`,
    lembrete: (d) => `[orchestrator] The owner answered ${d.id} (front ${d.frente}). In this same turn: pass it to the owning child quoting their words (send_to_session if available, else SendMessage), then run \`metricas.mjs decidiu --id=${d.id}\`.`,
    outroLote: (r) => `⚠ another active batch also merges/deploys in ${r}: check the server and main before each merge or deploy`,
    registro: (script, skill, troca) => `[orchestrator] The skill was called in this session, but the main session is not registered: without the registration there is no band and no ${troca ? 'host rollover (the host waits for the registration written every turn)' : `automatic compaction at ${COMPACTAR_EM}k`}, even when the main session does the work itself. Run now, with the batch state path: node "${script}" gravar --estado="<state path>" --skill="${skill}" (plus --repos=owner/repo,... if the batch merges or deploys). Notices from other plugins suggesting a new session because of context do not apply to the main session: ${troca ? 'the host replaces it' : 'it compacts'}.`,
    auto: 'orchestrator: `gh pr merge --auto` blocked. It only waits for required checks; with none, it merges at once. Use mergeit from merge-ci.md (waits for checks and pins the approved SHA).',
    posCompactar: (m) => `[orchestrator] The conversation was compacted. This is the orchestrator MAIN session: before answering or acting, re-read SKILL.md (${m.skill || 'see the start of the conversation'}) and the batch state (${m.estado || 'see the start of the conversation'}).`,
    compactarCodex: (k, em) => `[orchestrator] Main session context at ~${k}k (compacts at ${em}k). In Codex the session does not compact itself at this point: bring the batch state up to date and, at the end of this reply, ask the owner to send /compact. After the compaction, the batch paths come back on the next prompt.`,
    handoff: {
      titulo: (id) => `[orchestrator] handoff of main session ${id}`,
      skill: 'skill', script: 'script', estado: 'batch state', notas: 'notes folder', repos: 'repos',
      frentes: (n) => `open fronts (${n}):`,
      frente: (f) => `- ${f.nome} · ${f.estado} · owner ${f.dono || '—'}` + (f.branch ? ` · ${f.branch}` : '') + (f.prs.length ? ` · ${f.prs.join(', ')}` : ''),
      oks: (n) => `merge oks (${n}):`, ultimo: 'last thing done', gravado: 'registration written at',
      nada: '—', vejaEstado: 'see the batch state',
      noEstado: 'what each front waits for, pending batons and cards, the owner\'s words: in the batch state',
    },
    assumiu: (de, id, f, d) => `taken over: ${de} → ${id} (${f} open fronts, ${d} queued decisions)`,
    jaAssumido: (de, id) => `nothing to take over: ${de} was already taken over by ${id}`,
    semAntigo: (de) => `nothing to take over: ${de} has no main-session registration (already taken over or batch ended)`,
    conflito: (id) => `this session (${id}) already has its own registration from another batch: nothing was moved (run assumir before any gravar)`,
    mesmoId: '--de: it is this session\'s id',
    semTroca: `assumir only runs in the successor opened by the host (${ROLLOVER_ENV}=1 in the environment)`,
    comum: 'plain session: no batch, no band and no registration notice',
    briefLer: (f) => `--brief: could not read ${f}`,
    frenteViva: (n, e) => `front ${n} is ${e}: only a queued front moves to another main session`,
    frenteFora: (n) => `front ${n} is not in this main session's batch: register it first with frente --estado=fila`,
    briefFora: (f) => `--brief: ${f} must be a .md inside the batch state folder`,
    briefSemEstado: '--brief: the main session has no readable batch state (run gravar --estado=...)',
    dividiu: (a, f, n) => `split ${a} written to ${f} (${n} fronts left this batch)`,
    comoAbrir: (b) => `For the owner: open a new session in the same project (no parent, not through the main session) and paste the contents of ${b}. The new session becomes the main session for that subject.`,
  },
}[lang];

function fmt(n) {
  return n.toLocaleString(lang === 'pt' ? 'pt-BR' : 'en-US');
}

function dir() {
  const base = process.env.CLAUDE_CONFIG_DIR || path.join(os.homedir(), '.claude');
  return path.join(base, 'orquestrador', 'sessoes');
}

function arquivo(id) {
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(id || '')) return null;
  return path.join(dir(), `${id}.json`);
}

// lote@1 da mesma sessão: outra pasta, para não se misturar aos registros que `emComum` varre.
function arquivoDoLote(f) {
  return path.join(path.dirname(dir()), 'lotes', path.basename(f));
}

function ler(f) {
  try {
    return JSON.parse(fs.readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
}

function args(argv) {
  const out = { bastao: [], texto: [], limite: [] };
  for (const a of argv) {
    const m = /^--([a-z-]+)(?:=([\s\S]*))?$/.exec(a);
    if (!m) continue;
    if (Array.isArray(out[m[1]])) out[m[1]].push(m[2] ?? '');
    else out[m[1]] = m[2] ?? '';
  }
  return out;
}

function inteiro(o, k, padrao = 0) {
  const v = o[k] ?? String(padrao);
  if (!/^\d{1,7}$/.test(String(v))) throw new Error(TXT.bad(k, v));
  return Number(v);
}

function caminho(o, k, anterior) {
  if (o[k] === undefined) return anterior || '';
  const v = o[k];
  if (v.length > 500) throw new Error(TXT.longo(`--${k}`, 500, v.length));
  if (/[\r\n\0]/.test(v)) throw new Error(TXT.bad(k, v.slice(0, 40)));
  return v;
}

export function calcular(o) {
  const m = {
    frentes: inteiro(o, 'frentes'),
    sessoes: inteiro(o, 'sessoes'),
    reaproveitadas: inteiro(o, 'reaproveitadas'),
    subagentes: inteiro(o, 'subagentes'),
    prs: inteiro(o, 'prs'),
    pico: inteiro(o, 'pico'),
    bastoes: o.bastao.map((b) => {
      const p = /^(\d{1,4}):(\d{1,4}):(\d{1,4})$/.exec(b);
      if (!p) throw new Error(TXT.badBaton(b));
      return { entrega: Number(p[1]), inicio: Number(p[2]), passos: Number(p[3]) };
    }),
  };
  const piso = (m.reaproveitadas + m.subagentes) * PISO;
  const bastao = m.bastoes.reduce((s, b) => s + Math.max(0, b.entrega - b.inicio) * b.passos, 0);
  m.economia = { piso, bastao, total: piso + bastao };
  return m;
}

function texto(o, k, max, obrigatorio = false) {
  const v = (o[k] ?? '').trim();
  if (obrigatorio && !v) throw new Error(TXT.vazio(`--${k}`));
  if (v.length > max) throw new Error(TXT.longo(`--${k}`, max, v.length));
  if (/[\0]/.test(v)) throw new Error(TXT.bad(k, v.slice(0, 40)));
  return v.replace(/\s*[\r\n]+\s*/g, ' ');
}

function listaRepos(v) {
  const l = v.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean);
  if (l.length > 20 || l.some((x) => !/^[a-z0-9_.-]+\/[a-z0-9_.-]+$/.test(x))) throw new Error(TXT.bad('repos', v));
  return l;
}

// Repositórios deste lote que outra principal ativa (arquivo dentro da validade) também registrou.
function emComum(id, m) {
  const meus = new Set(m.repos || []);
  if (!meus.size) return [];
  const achados = new Set();
  for (const nome of fs.readdirSync(dir())) {
    if (!nome.endsWith('.json') || nome === `${id}.json`) continue;
    const outro = ler(path.join(dir(), nome));
    if (!outro || !(Date.now() - outro.at < VALIDADE_MS)) continue;
    for (const r of outro.repos || []) if (meus.has(r)) achados.add(r);
  }
  return [...achados];
}

// Registro de uma principal com lote ativo: arquivo legível e gravado há menos de 7 dias.
function ativa(id) {
  const f = arquivo(id);
  const m = f && ler(f);
  return m && Date.now() - m.at < VALIDADE_MS ? m : null;
}

export function idDaSessao(o = {}, env = process.env) {
  return o.sessao || o.session || env.CLAUDE_CODE_SESSION_ID || env.CODEX_THREAD_ID || '';
}

// O host troca a principal por uma sessão nova (em vez de compactar) quando põe esta variável.
export function hostTroca(env = process.env) {
  return env[ROLLOVER_ENV] === '1';
}

function sessaoAtual(o) {
  const f = arquivo(idDaSessao(o));
  if (!f) throw new Error(TXT.noSession);
  return f;
}

// Escrita atômica (temporário + rename): a faixa e o host nunca leem um JSON pela metade.
// No Windows o rename falha (EPERM/EBUSY/EACCES) enquanto outro processo lê o destino: tenta de
// novo algumas vezes e, se ainda falhar, escreve direto, porque o rename nunca derruba o gravar.
const RENAME_TENTATIVAS = 5;
const RENAME_BLOQUEIO = new Set(['EPERM', 'EBUSY', 'EACCES']);
export function escrever(f, m, ops = fs) {
  const txt = JSON.stringify(m, null, 2);
  const tmp = `${f}.${process.pid}.tmp`;
  try {
    ops.writeFileSync(tmp, txt);
    for (let i = 1; ; i++) {
      try {
        ops.renameSync(tmp, f);
        return;
      } catch (e) {
        if (!RENAME_BLOQUEIO.has(e.code)) throw e;
        if (i >= RENAME_TENTATIVAS) break;
        Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 20 + 10 * i);
      }
    }
    ops.writeFileSync(f, txt);
  } finally {
    // Depois de um rename que deu certo o temporário já não existe; em qualquer outra saída, sai daqui.
    try { ops.unlinkSync(tmp); } catch {}
  }
}

function salvar(f, m) {
  fs.mkdirSync(dir(), { recursive: true });
  escrever(f, m);
  gravarLote(f, m);
  try {
    gravarEconomia(path.basename(f, '.json'), m.economia, m.lote ?? 'legado', m.economiaDe);
  } catch (err) {
    console.error(`savings@1 não gravado: ${err.message}`);
  }
}

// savings@1 (docs/CONTRACT.md do Remote Claude, "Economia dos plugins"): uma linha por evento, só
// acréscimo, com o delta em tokens (o lote@1 está em k). O já gravado é a soma das linhas do mesmo
// lote no próprio arquivo, então regravar com os mesmos números, ou baixar e voltar a subir, não
// conta duas vezes; um lote novo na mesma sessão (depois do `fim`) começa do zero.
export const SAVINGS_SCHEMA = 'savings@1';

function arquivoDeEconomia(id) {
  return path.join(path.dirname(dir()), 'savings', `${id}.jsonl`);
}

// O mesmo filtro do leitor do RC: linha que ele ignora não conta como gravada.
function linhaDeEconomia(x, id, lote) {
  return x.schema === SAVINGS_SCHEMA && x.session === id && x.source === 'orquestrador' && (x.lote ?? 'legado') === lote &&
    Number.isInteger(x.tokens) && x.tokens >= 0 && x.tokens <= 10_000_000;
}

function lerEconomia(id, lote) {
  const gravado = { piso: 0, bastao: 0 };
  let atual = '';
  try {
    atual = fs.readFileSync(arquivoDeEconomia(id), 'utf8');
  } catch {}
  for (const linha of atual.split('\n')) {
    try {
      const x = JSON.parse(linha);
      if (linhaDeEconomia(x, id, lote) && Object.hasOwn(gravado, x.kind)) gravado[x.kind] += x.tokens;
    } catch {}
  }
  return { gravado, atual };
}

// `economiaDe` ({ id: { piso, bastao } }) é o que outras sessões do mesmo lote já gravaram: depois
// da troca pelo host, a sucessora só lança o que passar disso.
function gravarEconomia(id, eco = {}, lote = 'legado', economiaDe = {}) {
  const f = arquivoDeEconomia(id);
  const { gravado, atual } = lerEconomia(id, lote);
  for (const [outro, v] of Object.entries(economiaDe)) {
    if (outro === id) continue;
    for (const kind of Object.keys(gravado)) gravado[kind] += Number.isInteger(v?.[kind]) ? v[kind] : 0;
  }
  const at = new Date().toISOString();
  const linhas = ['piso', 'bastao']
    .map((kind) => ({ kind, tokens: (Number.isInteger(eco[kind]) ? eco[kind] : 0) * 1000 - gravado[kind] }))
    .filter((x) => x.tokens > 0)
    .map((x) => JSON.stringify({ schema: SAVINGS_SCHEMA, at, session: id, source: 'orquestrador', kind: x.kind, tokens: Math.min(x.tokens, 10_000_000), basis: 'estimate', lote }));
  if (!linhas.length) return;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  fs.appendFileSync(f, (atual && !atual.endsWith('\n') ? '\n' : '') + linhas.join('\n') + '\n');
}

// O registro em lote@1. Só grava documento válido: um erro aqui vai para o stderr e nunca impede
// o registro (a faixa e a compactação dependem dele, não do lote).
export function montarLote(id, m) {
  const n = (v) => (Number.isInteger(v) && v >= 0 ? v : 0);
  const eco = m.economia || {};
  return {
    schema: LOTE_SCHEMA,
    session: id,
    at: n(m.at),
    lang: m.lang === 'en' ? 'en' : 'pt',
    estado: m.estado || '',
    repos: m.repos || [],
    frentes: m.frentesLote || [],
    decisoes: (m.decisoes || []).map((d) => ({
      id: d.id, frente: d.frente, pergunta: d.pergunta, opcoes: d.opcoes || [], contexto: d.contexto || '', relatorio: d.relatorio || '',
    })),
    oksMerge: m.oksMerge || [],
    bastoes: m.bastoes || [],
    metricas: {
      frentes: n(m.frentes), sessoes: n(m.sessoes), reaproveitadas: n(m.reaproveitadas), subagentes: n(m.subagentes),
      prs: n(m.prs), pico: n(m.pico),
      economia: { piso: n(eco.piso), bastao: n(eco.bastao), total: n(eco.total) },
      unidade: 'k-tokens-estimado',
    },
  };
}

function gravarLote(f, m) {
  const l = montarLote(path.basename(f, '.json'), m);
  const erros = validarLote(l);
  if (erros.length) {
    console.error(`lote@1 não gravado: ${erros.join('; ')}`);
    return;
  }
  const destino = arquivoDoLote(f);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  escrever(destino, l);
}

function frente(o) {
  const f = sessaoAtual(o);
  const m = ler(f);
  if (!m) throw new Error(TXT.semRegistro);
  const nome = texto(o, 'nome', 60, true);
  const lista = m.frentesLote || [];
  const antes = lista.find((x) => x.nome === nome) || { nome, dono: '', estado: 'ativa', branch: '', prs: [] };
  const fr = {
    nome,
    dono: o.dono !== undefined ? texto(o, 'dono', 100) : antes.dono,
    estado: o.estado !== undefined ? o.estado : antes.estado,
    branch: o.branch !== undefined ? texto(o, 'branch', 200) : antes.branch,
    prs: o.prs !== undefined ? o.prs.split(',').map((x) => x.trim().toLowerCase()).filter(Boolean) : antes.prs,
    at: Date.now(),
  };
  const erros = validarLote({ ...montarLote('x', m), frentes: [fr] }).filter((x) => x.startsWith('frentes['));
  if (erros.length) throw new Error(TXT.bad('frente', erros.join('; ')));
  m.frentesLote = [...lista.filter((x) => x.nome !== nome), fr];
  m.at = Date.now();
  salvar(f, m);
}

function okMerge(o) {
  const f = sessaoAtual(o);
  const m = ler(f);
  if (!m) throw new Error(TXT.semRegistro);
  const oks = lerOksMerge(o.linha ?? '');
  if (!oks.length) throw new Error(TXT.bad('linha', (o.linha ?? '').slice(0, 80)));
  const at = Date.now();
  let lista = m.oksMerge || [];
  for (const ok of oks) lista = [...lista.filter((x) => !(x.repo === ok.repo && x.pr === ok.pr)), { ...ok, at }];
  m.oksMerge = lista;
  m.at = at;
  salvar(f, m);
  for (const ok of oks) console.log(`${ok.repo}#${ok.pr} @${ok.sha}`);
}

// Fila de decisões do dono: a principal registra o que um retorno de filha pede a ele e, no fim
// da rodada, pergunta até 4 de uma vez (AskUserQuestion: 2 a 4 opções por pergunta). Sai da fila
// só com `decidiu`, depois da resposta do dono.
function decisao(o) {
  const f = sessaoAtual(o);
  const m = ler(f) || { v: 2, lang, ...calcular({ bastao: [] }), compactarEm: COMPACTAR_EM, compactacoes: 0 };
  const fila = m.decisoes || [];
  const opcoes = (o.opcoes ?? '').split('|').map((s) => s.trim()).filter(Boolean);
  if (opcoes.length < 2 || opcoes.length > 4) throw new Error(TXT.qtdOpcoes(opcoes.length));
  opcoes.forEach((s, i) => {
    if (s.length > OPCAO_MAX) throw new Error(TXT.longo(`--opcoes[${i}]`, OPCAO_MAX, s.length));
  });
  const id = o.id ? texto(o, 'id', 10) : `D${m.proxDecisao || 1}`;
  if (!/^[A-Za-z0-9]{1,10}$/.test(id)) throw new Error(TXT.bad('id', id));
  const d = {
    id,
    frente: texto(o, 'frente', 60, true),
    pergunta: texto(o, 'pergunta', 240, true),
    opcoes,
    contexto: texto(o, 'contexto', 300),
    relatorio: caminho(o, 'relatorio', ''),
  };
  const i = fila.findIndex((x) => x.id === id);
  if (i >= 0) fila[i] = d;
  else fila.push(d);
  const n = /^D(\d+)$/.exec(id);
  if (n) m.proxDecisao = Math.max(m.proxDecisao || 1, Number(n[1]) + 1);
  m.decisoes = fila;
  m.at = Date.now();
  salvar(f, m);
  console.log(id);
}

// Bloco do handoff da principal, pedido pelo host antes da troca. Só lê o registro: o que não
// está nele (palavras do dono, o que cada frente espera) fica no arquivo de estado.
function handoff(o) {
  const f = sessaoAtual(o);
  const m = ler(f);
  if (!m) throw new Error(TXT.semRegistro);
  const h = TXT.handoff;
  const abertas = (m.frentesLote || []).filter((x) => x.estado !== 'concluida');
  const fila = m.decisoes || [];
  const oks = m.oksMerge || [];
  const ultimo = texto(o, 'ultimo', 300);
  console.log([
    h.titulo(path.basename(f, '.json')),
    `${h.skill}: ${m.skill || SKILL_MD}`,
    `${h.script}: ${here}`,
    `${h.estado}: ${m.estado || h.nada}`,
    `${h.notas}: ${m.estado ? path.dirname(m.estado) : h.nada}`,
    `${h.repos}: ${(m.repos || []).join(', ') || h.nada}`,
    h.frentes(abertas.length),
    ...abertas.map((x) => h.frente({ ...x, prs: x.prs || [] })),
    h.noEstado,
    TXT.fila(fila.length),
    ...fila.map((d) => `- ${d.id} [${d.frente}] ${d.pergunta}`),
    h.oks(oks.length),
    ...oks.map((x) => `- ${x.repo}#${x.pr} @${x.sha}`),
    TXT.line(m),
    `${h.ultimo}: ${ultimo || h.vejaEstado}`,
    `${h.gravado}: ${Number.isInteger(m.at) ? new Date(m.at).toISOString() : h.nada}`,
  ].join('\n'));
}

// Sucessora aberta pelo host: o registro (com fila de decisões, repos, compactarEm e métricas) e o
// lote@1 passam do id antigo para o desta sessão. Grava o novo antes de apagar o antigo e marca
// `assumidoDe`: repetir depois de uma queda no meio termina o que faltou sem contar outra troca.
function assumir(o) {
  const novo = sessaoAtual(o);
  const id = path.basename(novo, '.json');
  const de = o.de ?? '';
  const velho = arquivo(de);
  if (!velho) throw new Error(TXT.bad('de', de.slice(0, 40)));
  if (velho === novo) throw new Error(TXT.mesmoId);
  // Só a sessão que o host abriu para trocar assume: sem a variável, uma sessão qualquer tomaria o
  // registro de uma principal viva.
  if (!hostTroca()) throw new Error(TXT.semTroca);
  const atual = ler(novo);
  const antigo = ler(velho);
  if (!antigo) {
    if (fs.existsSync(velho)) throw new Error(TXT.bad('de', `${de} (registro ilegível)`));
    // Já assumido (a sucessora pode ter gravado depois): nada a fazer além de limpar o lote que sobrou.
    const assumido = atual?.assumidoDe === de;
    if (assumido && fs.existsSync(arquivoDoLote(velho))) fs.unlinkSync(arquivoDoLote(velho));
    console.log(assumido ? TXT.jaAssumido(de, id) : TXT.semAntigo(de));
    return;
  }
  if (atual && atual.assumidoDe !== de) throw new Error(TXT.conflito(id));
  // Desfazer (o host devolve à antiga) não conta como outra troca.
  const trocas = antigo.assumidoDe === id ? Math.max(0, (antigo.trocas || 0) - 1) : (antigo.trocas || 0) + 1;
  const economiaDe = { ...antigo.economiaDe, [de]: lerEconomia(de, antigo.lote ?? 'legado').gravado };
  const m = { ...antigo, at: Date.now(), trocas, assumidoDe: de, economiaDe };
  salvar(novo, m);
  fs.unlinkSync(velho);
  if (fs.existsSync(arquivoDoLote(velho))) fs.unlinkSync(arquivoDoLote(velho));
  const abertas = (m.frentesLote || []).filter((x) => x.estado !== 'concluida').length;
  console.log(TXT.assumiu(de, id, abertas, (m.decisoes || []).length));
}

// Triagem: a skill foi chamada, mas o dono escolheu sessão comum. A marca cala o aviso de registro
// esquecido (faixa e hook do Codex); fica fora de `sessoes/`, que `emComum` e o host varrem.
function arquivoComum(id) {
  return arquivo(id) && path.join(path.dirname(dir()), 'comuns', `${id}.json`);
}

// `desde`: quando a skill foi chamada de novo. A marca anterior a isso cai: o dono pediu o
// orquestrador outra vez e o aviso de registro esquecido volta a valer.
export function sessaoComum(id, desde = 0) {
  const c = arquivoComum(id);
  const m = c && ler(c);
  if (m && desde && !(m.at >= desde)) {
    fs.rmSync(c, { force: true });
    return false;
  }
  return !!m && Date.now() - m.at < VALIDADE_MS;
}

function fim(id) {
  const f = arquivo(id);
  if (!f) return;
  for (const x of [f, arquivoDoLote(f), arquivoCodex(id)]) if (fs.existsSync(x)) fs.unlinkSync(x);
}

function comum(o) {
  const id = idDaSessao(o);
  const c = arquivoComum(id);
  if (!c) throw new Error(TXT.noSession);
  fim(id);
  fs.mkdirSync(path.dirname(c), { recursive: true });
  escrever(c, { at: Date.now() });
  console.log(TXT.comum);
}

// Divisão de assunto numa principal nova (`orquestrador/divisao@1`, docs/divisao-v1.md). O host
// (Remote Claude) pode ler a pasta `divisoes/` e oferecer um botão que abre a sessão com `prompt`.
export const DIVISAO_SCHEMA = 'orquestrador/divisao@1';
export const BRIEF_MAX = 16000;
const ASSUNTO = /^[a-z0-9][a-z0-9-]{0,39}$/;

export function comandoDaSkill(l) {
  return l === 'en' ? '/orchestrator' : '/orquestrador';
}

// Erros do documento contra divisao@1; lista vazia quando vale.
export function validarDivisao(d) {
  const e = [];
  if (!d || typeof d !== 'object') return ['documento: esperado objeto'];
  if (d.schema !== DIVISAO_SCHEMA) e.push(`schema: esperado ${DIVISAO_SCHEMA}`);
  if (typeof d.de !== 'string' || !/^[A-Za-z0-9_-]{1,100}$/.test(d.de)) e.push('de: id inválido');
  if (!Number.isInteger(d.at) || d.at < 0) e.push('at: esperado int');
  if (!['pt', 'en'].includes(d.lang)) e.push('lang: pt|en');
  if (typeof d.assunto !== 'string' || !ASSUNTO.test(d.assunto)) e.push('assunto: [a-z0-9-], até 40');
  if (typeof d.titulo !== 'string' || !d.titulo || d.titulo.length > 80) e.push('titulo: 1 a 80 caracteres');
  for (const k of ['estadoOrigem', 'brief']) if (typeof d[k] !== 'string' || d[k].length > 500) e.push(`${k}: caminho até 500`);
  if (!Array.isArray(d.repos) || d.repos.length > 20 || d.repos.some((r) => typeof r !== 'string' || !REPO.test(r))) e.push('repos: até 20 owner/repo');
  if (!Array.isArray(d.frentes) || !d.frentes.length || d.frentes.length > 20
    || d.frentes.some((x) => typeof x !== 'string' || !x || x.length > 60)) e.push('frentes: 1 a 20 nomes de até 60');
  const cmd = comandoDaSkill(d.lang);
  if (typeof d.prompt !== 'string' || !d.prompt.startsWith(`${cmd}\n`) || d.prompt.length > BRIEF_MAX + 100) {
    e.push(`prompt: ${cmd} na primeira linha, até ${BRIEF_MAX + 100}`);
  }
  return e;
}

// O brief da divisão fica na pasta de notas do lote (a do estado) e é .md: caminho real (symlink
// resolvido) com prefixo dessa pasta, para o prompt da principal nova não ler arquivo arbitrário.
function briefNaPasta(brief, estado) {
  if (!estado) throw new Error(TXT.briefSemEstado);
  if (!/\.md$/i.test(brief)) throw new Error(TXT.briefFora(brief));
  let pasta;
  let real;
  try {
    pasta = fs.realpathSync(path.dirname(path.resolve(estado)));
  } catch {
    throw new Error(TXT.briefSemEstado);
  }
  try {
    real = fs.realpathSync(path.resolve(brief));
  } catch {
    throw new Error(TXT.briefLer(brief));
  }
  const rel = path.relative(pasta, real);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel) || !/\.md$/i.test(real)) throw new Error(TXT.briefFora(brief));
  return real;
}

function dividir(o) {
  const f = sessaoAtual(o);
  const id = path.basename(f, '.json');
  const m = ativa(id);
  if (!m) throw new Error(TXT.semRegistro);
  const assunto = texto(o, 'assunto', 40, true);
  if (!ASSUNTO.test(assunto)) throw new Error(TXT.bad('assunto', assunto));
  const brief = caminho(o, 'brief', '');
  if (!brief) throw new Error(TXT.vazio('--brief'));
  const real = briefNaPasta(brief, m.estado);
  let corpo;
  try {
    corpo = fs.readFileSync(real, 'utf8').trim();
  } catch {
    throw new Error(TXT.briefLer(brief));
  }
  if (!corpo) throw new Error(TXT.vazio('--brief'));
  if (corpo.length > BRIEF_MAX) throw new Error(TXT.longo('--brief', BRIEF_MAX, corpo.length));
  const nomes = [...new Set((o.frentes ?? '').split(',').map((x) => x.trim()).filter(Boolean))];
  const lista = m.frentesLote || [];
  for (const n of nomes) {
    const fr = lista.find((x) => x.nome === n);
    if (!fr) throw new Error(TXT.frenteFora(n));
    if (fr.estado !== 'fila') throw new Error(TXT.frenteViva(n, fr.estado));
  }
  const d = {
    schema: DIVISAO_SCHEMA,
    de: id,
    at: Date.now(),
    lang,
    assunto,
    titulo: texto(o, 'titulo', 80, true),
    estadoOrigem: m.estado || '',
    brief: real,
    repos: o.repos !== undefined ? listaRepos(o.repos) : m.repos || [],
    frentes: nomes,
    prompt: `${comandoDaSkill(lang)}\n\n${corpo}`,
  };
  const erros = validarDivisao(d);
  if (erros.length) throw new Error(TXT.bad('dividir', erros.join('; ')));
  const destino = path.join(path.dirname(dir()), 'divisoes', `${id}-${assunto}.json`);
  fs.mkdirSync(path.dirname(destino), { recursive: true });
  escrever(destino, d);
  const saem = lista.filter((x) => nomes.includes(x.nome)).length;
  if (saem) {
    m.frentesLote = lista.filter((x) => !nomes.includes(x.nome));
    m.at = Date.now();
    salvar(f, m);
  }
  console.log(TXT.dividiu(assunto, destino, saem));
  console.log(TXT.comoAbrir(d.brief));
}

// Lições do fim do lote para a ferramenta `suggest_lessons` do Remote Claude. O contrato é fixo:
// { plugin, pluginVersion, lessons: [{ text 20..600, lang pt|en, kind armadilha|limite-do-app }] (1..5) }.
// O nome vai sempre como "orquestrador", nas duas edições.
export const LICAO_MIN = 20;
export const LICAO_MAX = 600;
export const LICOES_MAX = 5;
export const TIPOS_LICAO = ['armadilha', 'limite-do-app'];
const SENSIVEIS = [
  ['caminho', /(?:^|[^A-Za-z0-9])[A-Za-z]:[\\/]|\\\\[A-Za-z0-9._-]+\\|(?:^|[\s"'`(=])~?\/[A-Za-z0-9._-]+\/|(?:^|[\s"'`(=])~\/[A-Za-z0-9._-]/],
  ['e-mail', /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+\.[A-Za-z0-9.-]+/],
  ['url', /\b[a-z][a-z0-9+.-]*:\/\/|\bwww\.[a-z0-9-]+\./i],
  ['ipv4', /\b(?:\d{1,3}\.){3}\d{1,3}\b/],
  ['token', /\b(?:sk-[A-Za-z0-9_-]{6,}|gh[pousr]_[A-Za-z0-9]{6,}|github_pat_\w{6,}|xox[a-z]-[A-Za-z0-9-]{4,}|AKIA[0-9A-Z]{8,})/],
];

function entropia(s) {
  const n = {};
  for (const c of s) n[c] = (n[c] || 0) + 1;
  return Object.values(n).reduce((h, k) => h - (k / s.length) * Math.log2(k / s.length), 0);
}

// Devolve a lista de problemas (vazia = pode enviar). Cada problema: { index, motivo }.
export function validarLicoes(licoes) {
  const prob = [];
  if (!Array.isArray(licoes) || licoes.length < 1 || licoes.length > LICOES_MAX) {
    return [{ index: -1, motivo: TXT.qtdLicoes(Array.isArray(licoes) ? licoes.length : 0) }];
  }
  licoes.forEach((l, index) => {
    const t = typeof l?.text === 'string' ? l.text : '';
    if (t.length < LICAO_MIN || t.length > LICAO_MAX) prob.push({ index, motivo: TXT.tamLicao(t.length) });
    if (!['pt', 'en'].includes(l?.lang)) prob.push({ index, motivo: TXT.bad('lang', String(l?.lang)) });
    if (!TIPOS_LICAO.includes(l?.kind)) prob.push({ index, motivo: TXT.bad('kind', String(l?.kind)) });
    for (const [nome, re] of SENSIVEIS) if (re.test(t)) prob.push({ index, motivo: TXT.sensivel(nome) });
    // Chave ou token sem prefixo conhecido: palavra longa, letras e dígitos misturados, alta entropia.
    for (const w of t.match(/[A-Za-z0-9_+/=-]{20,}/g) || []) {
      if (/\d/.test(w) && /[A-Za-z]/.test(w) && entropia(w) >= 3.5) {
        prob.push({ index, motivo: TXT.sensivel('token') });
        break;
      }
    }
  });
  return prob;
}

function versaoDoPlugin() {
  for (let d = path.dirname(here), i = 0; i < 6; i++, d = path.dirname(d)) {
    const f = path.join(d, '.claude-plugin', 'plugin.json');
    if (fs.existsSync(f)) return String(JSON.parse(fs.readFileSync(f, 'utf8')).version || '');
  }
  return '';
}

function licoes(o) {
  const ling = o.lang ?? lang;
  let lista = [
    ...o.texto.map((text) => ({ text, lang: ling, kind: 'armadilha' })),
    ...o.limite.map((text) => ({ text, lang: ling, kind: 'limite-do-app' })),
  ];
  if (o.arquivo) {
    const j = JSON.parse(fs.readFileSync(o.arquivo, 'utf8'));
    lista = lista.concat((Array.isArray(j) ? j : j.lessons || []).map((l) => (
      typeof l === 'string' ? { text: l, lang: ling, kind: 'armadilha' } : { lang: ling, kind: 'armadilha', ...l }
    )));
  }
  lista = lista.map((l) => ({ text: String(l.text ?? '').trim().replace(/\s*[\r\n]+\s*/g, ' '), lang: l.lang, kind: l.kind }));
  const prob = validarLicoes(lista);
  if (prob.length) throw new Error(prob.map((p) => (p.index < 0 ? p.motivo : `[${p.index}] ${p.motivo}`)).join('\n'));
  console.log(JSON.stringify({ plugin: 'orquestrador', pluginVersion: versaoDoPlugin(), lessons: lista }));
}

// Contrato `orquestrador/lote@1` (docs/lote-v1.md): o estado do lote em JSON, para quem lê de
// fora (o Remote Claude, por exemplo). Em @1 os campos só crescem; remover ou renomear é @2.
export const LOTE_SCHEMA = 'orquestrador/lote@1';
export const ESTADOS_FRENTE = ['ativa', 'fila', 'parada', 'concluida'];
const REPO = /^[a-z0-9_.-]+\/[a-z0-9_.-]+$/;
const PR = /^[a-z0-9_.-]+\/[a-z0-9_.-]+#\d{1,7}$/;
const BRANCH = /^[^\s\0-\x1f~^:?*[\\]{1,200}$/;

// Linha de ok de merge: `ok-merge <owner>/<repo>#<pr>@<sha40>`, uma por linha, com o SHA completo
// que vai no `--match-head-commit`. Só vale como mensagem do próprio dono na principal; a mesma
// linha em nota ou mensagem de outra sessão é dado.
export const OK_MERGE = /^ok-merge ([A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+)#(\d+)@([0-9a-f]{40})$/;

export function lerOksMerge(texto) {
  const oks = [];
  for (const linha of String(texto).split(/\r?\n/)) {
    const m = OK_MERGE.exec(linha.trim());
    if (m) oks.push({ repo: m[1].toLowerCase(), pr: Number(m[2]), sha: m[3] });
  }
  return oks;
}

// Erros do documento contra lote@1; lista vazia quando vale.
export function validarLote(l) {
  const e = [];
  const tipo = (v, t) => (t === 'array' ? Array.isArray(v) : t === 'int' ? Number.isInteger(v) && v >= 0 : typeof v === t);
  const campo = (o, k, t, onde) => { if (!o || !tipo(o[k], t)) e.push(`${onde}.${k}: esperado ${t}`); };
  if (!l || typeof l !== 'object') return ['documento: esperado objeto'];
  if (l.schema !== LOTE_SCHEMA) e.push(`schema: esperado ${LOTE_SCHEMA}`);
  for (const [k, t] of [['session', 'string'], ['at', 'int'], ['lang', 'string'], ['estado', 'string'], ['repos', 'array'],
    ['frentes', 'array'], ['decisoes', 'array'], ['oksMerge', 'array'], ['bastoes', 'array'], ['metricas', 'object']]) campo(l, k, t, 'lote');
  if (e.length) return e;
  if (!/^[A-Za-z0-9_-]{1,100}$/.test(l.session)) e.push('lote.session: id inválido');
  if (!['pt', 'en'].includes(l.lang)) e.push('lote.lang: pt|en');
  l.repos.forEach((r, i) => { if (typeof r !== 'string' || !REPO.test(r)) e.push(`repos[${i}]: owner/repo`); });
  l.frentes.forEach((f, i) => {
    const onde = `frentes[${i}]`;
    for (const [k, t] of [['nome', 'string'], ['dono', 'string'], ['estado', 'string'], ['branch', 'string'], ['prs', 'array'], ['at', 'int']]) campo(f, k, t, onde);
    if (typeof f?.nome === 'string' && (!f.nome || f.nome.length > 60)) e.push(`${onde}.nome: 1 a 60 caracteres`);
    if (typeof f?.dono === 'string' && f.dono && !/^[A-Za-z0-9_-]{1,100}$/.test(f.dono)) e.push(`${onde}.dono: id inválido`);
    if (typeof f?.estado === 'string' && !ESTADOS_FRENTE.includes(f.estado)) e.push(`${onde}.estado: ${ESTADOS_FRENTE.join('|')}`);
    if (typeof f?.branch === 'string' && f.branch && !BRANCH.test(f.branch)) e.push(`${onde}.branch: inválida`);
    if (Array.isArray(f?.prs) && (f.prs.length > 10 || f.prs.some((p) => typeof p !== 'string' || !PR.test(p)))) e.push(`${onde}.prs: até 10 owner/repo#N`);
  });
  l.decisoes.forEach((d, i) => {
    for (const [k, t] of [['id', 'string'], ['frente', 'string'], ['pergunta', 'string'], ['opcoes', 'array'], ['contexto', 'string'], ['relatorio', 'string']]) campo(d, k, t, `decisoes[${i}]`);
  });
  l.oksMerge.forEach((o, i) => {
    for (const [k, t] of [['repo', 'string'], ['pr', 'int'], ['sha', 'string'], ['at', 'int']]) campo(o, k, t, `oksMerge[${i}]`);
    if (typeof o?.repo === 'string' && !REPO.test(o.repo)) e.push(`oksMerge[${i}].repo: owner/repo em minúsculas`);
    if (typeof o?.sha === 'string' && !/^[0-9a-f]{40}$/.test(o.sha)) e.push(`oksMerge[${i}].sha: 40 hex`);
  });
  l.bastoes.forEach((b, i) => { for (const k of ['entrega', 'inicio', 'passos']) campo(b, k, 'int', `bastoes[${i}]`); });
  const m = l.metricas;
  for (const k of ['frentes', 'sessoes', 'reaproveitadas', 'subagentes', 'prs', 'pico']) campo(m, k, 'int', 'metricas');
  campo(m, 'economia', 'object', 'metricas');
  if (m.economia) for (const k of ['piso', 'bastao', 'total']) campo(m.economia, k, 'int', 'metricas.economia');
  if (m.unidade !== 'k-tokens-estimado') e.push('metricas.unidade: k-tokens-estimado');
  return e;
}

// ---- Codex (hooks/codex-hooks.json) ----------------------------------------------------------
// O Codex não tem faixa nem deixa um hook compactar: daqui sai só o que cabe no contexto do prompt
// do dono (UserPromptSubmit) e a recusa de `gh pr merge --auto` (PreToolUse). O estado do hook fica
// em `<config>/orquestrador/codex/<id>.json`, fora de `sessoes/`, que `emComum` e o Remote Claude varrem.
// Sobre o comando cru: aspas antes do `--auto` também contam (`gh pr merge 5 "--auto"`).
export const MERGE_AUTO_CODEX = /\bgh\s+pr\s+merge\b[^\n]*[\s'"]--auto\b/;
const SKILL_CODEX = /\$(orquestrador|orchestrator)(:(orquestrador|orchestrator))?(?![\w-])/i;
const TURNOS_SEM_REGISTRO = 2;
// O hook lê só o trecho novo do rollout desde o último prompt, e no máximo isto de uma vez (o fim).
const MAX_LEITURA = 32 * 1024 * 1024;

function arquivoCodex(id) {
  return path.join(path.dirname(dir()), 'codex', `${id}.json`);
}

// Contexto atual (último `token_count`, como o Remote Claude mede) e quantas compactações o rollout
// do Codex tem, continuando de `antes` (o que já foi lido). Só as linhas que interessam passam pelo
// JSON.parse.
export function lerRollout(texto, antes = {}) {
  let tokens = antes.tokens || 0;
  let compactacoes = antes.compactacoes || 0;
  for (const linha of String(texto).split('\n')) {
    if (linha.startsWith('{"timestamp"') && linha.includes(',"type":"compacted",')) {
      compactacoes++;
      tokens = 0;
    } else if (linha.includes('"type":"token_count"')) {
      try {
        const t = JSON.parse(linha).payload?.info?.last_token_usage;
        if (t) tokens = Number(t.total_tokens) || 0;
      } catch { /* linha cortada no meio da escrita: fica a anterior */ }
    }
  }
  return { tokens, compactacoes };
}

// Lê do `offset` guardado até a última linha completa e devolve o novo estado
// `{ path, offset, tokens, compactacoes }`. Outro arquivo, ou um menor que o offset, recomeça do zero.
// Mais de MAX_LEITURA novo: lê só o fim (pode perder uma compactação antiga; o contexto sai certo).
// Qualquer erro: null, e o hook segue sem as notas do rollout.
export function rollout(caminhoDoRollout, prev, maxLeitura = MAX_LEITURA) {
  let fd;
  try {
    if (typeof caminhoDoRollout !== 'string' || !caminhoDoRollout.endsWith('.jsonl')) return null;
    const size = fs.statSync(caminhoDoRollout).size;
    const base = prev && prev.path === caminhoDoRollout && Number.isInteger(prev.offset) && prev.offset <= size
      ? prev : { path: caminhoDoRollout, offset: 0, tokens: 0, compactacoes: 0 };
    const inicio = Math.max(base.offset, size - maxLeitura);
    const buf = Buffer.alloc(size - inicio);
    fd = fs.openSync(caminhoDoRollout, 'r');
    const lidos = fs.readSync(fd, buf, 0, buf.length, inicio);
    const fim = buf.subarray(0, lidos).lastIndexOf(0x0a) + 1;
    const r = lerRollout(buf.subarray(0, fim).toString('utf8'), base);
    return { path: caminhoDoRollout, offset: inicio + fim, ...r };
  } catch {
    return null;
  } finally {
    if (fd !== undefined) try { fs.closeSync(fd); } catch { /* já fechado */ }
  }
}

// As notas para o prompt do dono numa sessão Codex; `st` é o estado do hook, alterado no lugar.
export function notasDoPrompt({ id, prompt, m, st, r, comum = [], troca = false }) {
  const notas = [];
  if (!m) {
    if (SKILL_CODEX.test(prompt)) {
      // Skill chamada (de novo): recomeça a contagem, mesmo depois de um aviso ou de um `comum`.
      st.chamada = 0;
      st.avisouRegistro = false;
    } else if (st.chamada === undefined) {
      // fora do orquestrador
    } else if (!st.avisouRegistro && ++st.chamada >= TURNOS_SEM_REGISTRO) {
      st.avisouRegistro = true;
      notas.push(TXT.registro(here, SKILL_MD, troca));
    }
    return notas;
  }
  st.avisouRegistro = true;
  const ids = [...prompt.matchAll(/\b(D\d+)\s*:/g)].map((x) => x[1]);
  for (const d of m.decisoes || []) if (ids.includes(d.id)) notas.push(TXT.lembrete(d));
  const outro = comum.length ? TXT.outroLote(comum.join(', ')) : '';
  if (outro && outro !== st.avisado) notas.push(outro);
  st.avisado = outro;
  if (r) {
    if (st.compactacoes === undefined) st.compactacoes = r.compactacoes;
    if (r.compactacoes > st.compactacoes) {
      m.compactacoes = (m.compactacoes || 0) + (r.compactacoes - st.compactacoes);
      st.compactacoes = r.compactacoes;
      notas.push(TXT.posCompactar(m));
    }
    // Com a troca pelo host não há limite a avisar: quem age é o host.
    const limite = troca ? 0 : (m.compactarEm || 0) * 1000;
    if (!limite || r.tokens < limite) st.alertado = false;
    else if (!st.alertado) {
      st.alertado = true;
      notas.push(TXT.compactarCodex(Math.round(r.tokens / 1000), m.compactarEm));
    }
  }
  return notas;
}

function lerStdin() {
  try {
    return JSON.parse(fs.readFileSync(0, 'utf8') || '{}') || {};
  } catch {
    return {};
  }
}

// O comando do Bash do Codex como o modelo o mandou: texto, ou lista de argumentos.
export function comandoDoTool(input) {
  const c = input && typeof input === 'object' ? input.command : input;
  if (typeof c === 'string') return c;
  if (Array.isArray(c)) return c.map(String).join(' ');
  return '';
}

// Um hook nunca derruba a sessão: qualquer erro sai calado, com código 0.
function codex(o) {
  try {
    codexHook(o);
  } catch { /* falha aberta */ }
}

function codexHook(o) {
  const e = lerStdin();
  const id = String(e.session_id || idDaSessao(o));
  if (!arquivo(id)) return;
  if (o.evento === 'pre-tool') {
    if (!MERGE_AUTO_CODEX.test(comandoDoTool(e.tool_input)) || !ativa(id)) return;
    process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: TXT.auto } }));
    return;
  }
  if (o.evento !== 'prompt') return;
  const fst = arquivoCodex(id);
  const st = ler(fst) || {};
  const antes = JSON.stringify(st);
  const m = ativa(id);
  const compactacoesAntes = m?.compactacoes;
  let r = null;
  if (m) {
    r = rollout(e.transcript_path, st.rollout);
    if (r) st.rollout = { path: r.path, offset: r.offset, tokens: r.tokens, compactacoes: r.compactacoes };
  }
  const chamou = SKILL_CODEX.test(String(e.prompt ?? ''));
  if (!m && sessaoComum(id, chamou ? Date.now() : 0)) st.avisouRegistro = true;
  const notas = notasDoPrompt({ id, prompt: String(e.prompt ?? ''), m, st, r, comum: m ? emComum(id, m) : [], troca: hostTroca() });
  if (m && m.compactacoes !== compactacoesAntes) salvar(arquivo(id), m);
  if (JSON.stringify(st) !== antes) {
    fs.mkdirSync(path.dirname(fst), { recursive: true });
    fs.writeFileSync(fst, JSON.stringify(st));
  }
  if (notas.length) process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'UserPromptSubmit', additionalContext: notas.join('\n') } }));
}

function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const o = args(rest);
  if (cmd === 'gravar') {
    const f = sessaoAtual(o);
    const antes = ler(f) || {};
    const m = calcular(o);
    m.estado = caminho(o, 'estado', antes.estado);
    m.skill = caminho(o, 'skill', antes.skill);
    m.compactarEm = o['compactar-em'] !== undefined ? inteiro(o, 'compactar-em') : antes.compactarEm ?? COMPACTAR_EM;
    m.compactacoes = antes.compactacoes || 0;
    m.repos = o.repos !== undefined ? listaRepos(o.repos) : antes.repos || [];
    m.decisoes = antes.decisoes || [];
    m.proxDecisao = antes.proxDecisao || 1;
    m.frentesLote = antes.frentesLote || [];
    m.oksMerge = antes.oksMerge || [];
    // A troca pelo host: `assumir` repetido e o desfazer dependem destes dois.
    if (antes.trocas) m.trocas = antes.trocas;
    if (antes.assumidoDe) m.assumidoDe = antes.assumidoDe;
    if (antes.economiaDe) m.economiaDe = antes.economiaDe;
    // Id do lote para o savings@1 (o `at` é regravado a cada passo); registro sem id é de antes dele.
    m.lote = antes.lote ?? (Object.keys(antes).length ? 'legado' : String(Date.now()));
    salvar(f, { v: 2, lang, at: Date.now(), ...m });
    const c = arquivoComum(path.basename(f, '.json'));
    if (c && fs.existsSync(c)) fs.unlinkSync(c);
    console.log(TXT.line(m));
    return;
  }
  if (cmd === 'decisao') return decisao(o);
  if (cmd === 'frente') return frente(o);
  if (cmd === 'ok-merge') return okMerge(o);
  if (cmd === 'licoes') return licoes(o);
  if (cmd === 'decidiu') {
    const f = sessaoAtual(o);
    const m = ler(f) || {};
    const fila = m.decisoes || [];
    const resto = fila.filter((x) => x.id !== o.id);
    if (resto.length === fila.length) throw new Error(TXT.semDecisao(o.id));
    m.decisoes = resto;
    m.at = Date.now();
    salvar(f, m);
    return;
  }
  if (cmd === 'decisoes') {
    const fila = (ler(sessaoAtual(o)) || {}).decisoes || [];
    console.log(TXT.fila(fila.length));
    for (const d of fila) {
      console.log(`${d.id} [${d.frente}] ${d.pergunta}` + (d.opcoes.length ? ` (${d.opcoes.join(' / ')})` : ''));
      if (d.contexto) console.log(`   ${d.contexto}`);
      if (d.relatorio) console.log(`   ${d.relatorio}`);
    }
    return;
  }
  if (cmd === 'registro') {
    if (!arquivo(o.session)) return;
    const desde = /^\d{1,15}$/.test(o.desde ?? '') ? Number(o.desde) : 0;
    if (!ativa(o.session) && !sessaoComum(o.session, desde)) console.log(TXT.registro(here, SKILL_MD, hostTroca()));
    return;
  }
  if (cmd === 'faixa') {
    const m = ativa(o.session);
    if (!m) return;
    const comum = emComum(o.session, m);
    // Com a troca pelo host, a faixa não compacta (compactarEm 0) nem anuncia o limite.
    const mf = hostTroca() ? { ...m, compactarEm: 0 } : m;
    process.stdout.write(JSON.stringify({
      text: TXT.band(m),
      detail: TXT.detail(mf),
      compactarEm: mf.compactarEm || 0,
      instrucoes: TXT.instr(m),
      aviso: TXT.aviso('%K'),
      decisoes: m.decisoes || [],
      naoRepassada: TXT.naoRepassada('%IDS'),
      lembretes: Object.fromEntries((m.decisoes || []).map((d) => [d.id, TXT.lembrete(d)])),
      outroLote: comum.length ? TXT.outroLote(comum.join(', ')) : '',
      auto: TXT.auto,
    }));
    return;
  }
  if (cmd === 'compactou') {
    const f = arquivo(o.session);
    const m = f && ler(f);
    if (!m) return;
    m.compactacoes = (m.compactacoes || 0) + 1;
    m.at = Date.now();
    escrever(f, m);
    return;
  }
  if (cmd === 'instrucoes') {
    const f = arquivo(idDaSessao(o));
    console.log(TXT.instr((f && ler(f)) || {}));
    return;
  }
  if (cmd === 'handoff') return handoff(o);
  if (cmd === 'assumir') return assumir(o);
  if (cmd === 'fim') return fim(idDaSessao(o));
  if (cmd === 'comum') return comum(o);
  if (cmd === 'dividir') return dividir(o);
  if (cmd === 'codex') return codex(o);
  throw new Error(TXT.usage);
}

if (process.argv[1] && path.resolve(process.argv[1]) === here) {
  try {
    main();
  } catch (err) {
    console.error(err.message);
    process.exit(1);
  }
}
