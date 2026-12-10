// O orquestrador numa sessão Codex: id da thread, hooks de hooks/codex-hooks.json e o verbo `codex`.
// Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { MERGE_AUTO_CODEX, comandoDoTool, idDaSessao, lerRollout, notasDoPrompt, rollout } from '../skills/orquestrador/scripts/metricas.mjs';

const raiz = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SCRIPTS = [
  ['hooks/codex-hooks.json', 'skills/orquestrador/scripts/metricas.mjs'],
  ['en/hooks/codex-hooks.json', 'en/skills/orchestrator/scripts/metricas.mjs'],
];

function rodar(args, { env = {}, stdin = '' } = {}) {
  const r = spawnSync(process.execPath, [path.join(raiz, 'skills/orquestrador/scripts/metricas.mjs'), ...args], {
    input: stdin, encoding: 'utf8',
    env: { ...process.env, CLAUDE_CODE_SESSION_ID: '', CODEX_THREAD_ID: '', ...env },
  });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

function config() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'orq-codex-'));
}

const linha = (o) => JSON.stringify({ timestamp: '2026-11-30T00:00:00.000Z', ordinal: 1, ...o });
const tokens = (n) => linha({ type: 'event_msg', payload: { type: 'token_count', info: { last_token_usage: { input_tokens: n - 10, total_tokens: n } } } });
const N = '\n';
const PARCIAL = '{"timestamp":"x","type":"event_msg"';
const compactado = linha({ type: 'compacted', payload: { message: '', replacement_history: [] } });

test('id da sessão: --sessao > --session > CLAUDE_CODE_SESSION_ID > CODEX_THREAD_ID', () => {
  const env = { CLAUDE_CODE_SESSION_ID: 'claude', CODEX_THREAD_ID: 'codex' };
  assert.equal(idDaSessao({ sessao: 'a', session: 'b' }, env), 'a');
  assert.equal(idDaSessao({ session: 'b' }, env), 'b');
  assert.equal(idDaSessao({}, env), 'claude');
  assert.equal(idDaSessao({}, { CODEX_THREAD_ID: 'codex' }), 'codex');
  assert.equal(idDaSessao({}, {}), '');
});

test('gravar no Codex usa CODEX_THREAD_ID; sem id nenhum, o erro cita as duas variáveis', () => {
  const dir = config();
  const r = rodar(['gravar', '--estado=C:/x/estado.md'], { env: { CLAUDE_CONFIG_DIR: dir, CODEX_THREAD_ID: '019a-thread' } });
  assert.equal(r.code, 0, r.err);
  assert.ok(fs.existsSync(path.join(dir, 'orquestrador', 'sessoes', '019a-thread.json')));
  const sem = rodar(['gravar'], { env: { CLAUDE_CONFIG_DIR: dir } });
  assert.equal(sem.code, 1);
  assert.match(sem.err, /CODEX_THREAD_ID/);
  const flag = rodar(['decisoes', '--sessao=019a-thread'], { env: { CLAUDE_CONFIG_DIR: dir } });
  assert.equal(flag.code, 0, flag.err);
});

test('rollout: contexto do último token_count e compactações', () => {
  assert.deepEqual(lerRollout([tokens(1000), tokens(250000)].join('\n')), { tokens: 250000, compactacoes: 0 });
  assert.deepEqual(lerRollout([tokens(250000), compactado].join('\n')), { tokens: 0, compactacoes: 1 });
  assert.deepEqual(lerRollout([tokens(250000), compactado, tokens(30000), '{"timestamp":"x","type":"event_msg","payload":{"type":"token_count"'].join('\n')), { tokens: 30000, compactacoes: 1 });
  // Texto do usuário com a mesma sequência vem escapado dentro de uma string: não conta.
  assert.equal(lerRollout(linha({ type: 'response_item', payload: { text: '"type":"compacted",' } })).compactacoes, 0);
});

test('prompt sem registro: lembra o gravar no segundo turno depois de chamar a skill, uma vez', () => {
  const st = {};
  assert.deepEqual(notasDoPrompt({ prompt: 'oi', st }), []);
  assert.deepEqual(notasDoPrompt({ prompt: 'use $orquestrador:orquestrador no lote', st }), []);
  assert.deepEqual(notasDoPrompt({ prompt: 'segue', st }), []);
  const notas = notasDoPrompt({ prompt: 'segue', st });
  assert.equal(notas.length, 1);
  assert.match(notas[0], /gravar --estado=/);
  assert.deepEqual(notasDoPrompt({ prompt: 'segue', st }), []);
  // Chamar a skill de novo (depois de um aviso ou de um `comum`) recomeça a contagem.
  st.avisouRegistro = true;
  assert.deepEqual(notasDoPrompt({ prompt: '$orquestrador outro lote', st }), []);
  assert.deepEqual(notasDoPrompt({ prompt: 'segue', st }), []);
  assert.equal(notasDoPrompt({ prompt: 'segue', st }).length, 1);
});

test('prompt da principal: lembrete de decisão, outro lote uma vez, aviso de contexto e caminhos após compactar', () => {
  const m = { estado: 'C:/n/estado.md', skill: 'C:/p/SKILL.md', compactarEm: 200, compactacoes: 0, decisoes: [{ id: 'D3', frente: 'api', pergunta: 'p', opcoes: ['a', 'b'] }] };
  const st = {};
  let notas = notasDoPrompt({ prompt: 'D3: a', m, st, r: { tokens: 100000, compactacoes: 2 }, comum: ['o/r'] });
  assert.equal(notas.length, 2);
  assert.match(notas[0], /respondeu D3/);
  assert.match(notas[1], /o\/r/);
  assert.equal(st.compactacoes, 2, 'compactações anteriores ao hook não re-injetam');
  notas = notasDoPrompt({ prompt: 'segue', m, st, r: { tokens: 210000, compactacoes: 2 }, comum: ['o/r'] });
  assert.equal(notas.length, 1);
  assert.match(notas[0], /~210k .*\/compact/);
  assert.deepEqual(notasDoPrompt({ prompt: 'segue', m, st, r: { tokens: 220000, compactacoes: 2 }, comum: ['o/r'] }), []);
  notas = notasDoPrompt({ prompt: 'segue', m, st, r: { tokens: 0, compactacoes: 3 }, comum: ['o/r'] });
  assert.equal(notas.length, 1);
  assert.match(notas[0], /compactada.*C:\/p\/SKILL\.md.*C:\/n\/estado\.md/);
  assert.equal(m.compactacoes, 1);
  assert.equal(st.alertado, false, 'o aviso de contexto rearma depois da compactação');
});

test('verbo codex: prompt e pre-tool com o evento do hook no stdin', () => {
  const dir = config();
  const env = { CLAUDE_CONFIG_DIR: dir };
  const rol = path.join(dir, 'rollout-x.jsonl');
  fs.writeFileSync(rol, tokens(240000) + N);
  const merge = JSON.stringify({ session_id: 'th-1', tool_name: 'Bash', tool_input: { command: 'gh pr merge 5 --squash --auto' } });
  // Sem registro: nada, nem a recusa.
  assert.equal(rodar(['codex', '--evento=pre-tool'], { env, stdin: merge }).out, '');
  assert.equal(rodar(['gravar', '--sessao=th-1', '--estado=E', '--skill=S'], { env }).code, 0);
  const deny = JSON.parse(rodar(['codex', '--evento=pre-tool'], { env, stdin: merge }).out);
  assert.equal(deny.hookSpecificOutput.permissionDecision, 'deny');
  assert.equal(rodar(['codex', '--evento=pre-tool'], { env, stdin: merge.replace(' --auto', '') }).out, '');
  const p = rodar(['codex', '--evento=prompt'], { env, stdin: JSON.stringify({ session_id: 'th-1', prompt: 'segue', transcript_path: rol }) });
  assert.equal(p.code, 0, p.err);
  const ctx = JSON.parse(p.out).hookSpecificOutput;
  assert.equal(ctx.hookEventName, 'UserPromptSubmit');
  assert.match(ctx.additionalContext, /~240k/);
  fs.appendFileSync(rol, compactado + N + tokens(20000) + N);
  const pos = JSON.parse(rodar(['codex', '--evento=prompt'], { env, stdin: JSON.stringify({ session_id: 'th-1', prompt: 'segue', transcript_path: rol }) }).out);
  assert.match(pos.hookSpecificOutput.additionalContext, /compactada/);
  const reg = JSON.parse(fs.readFileSync(path.join(dir, 'orquestrador', 'sessoes', 'th-1.json'), 'utf8'));
  assert.equal(reg.compactacoes, 1);
  assert.equal(rodar(['fim', '--sessao=th-1'], { env }).code, 0);
  assert.ok(!fs.existsSync(path.join(dir, 'orquestrador', 'codex', 'th-1.json')));
  // Id inválido no stdin: sai calado.
  assert.equal(rodar(['codex', '--evento=prompt'], { env, stdin: JSON.stringify({ session_id: '../x' }) }).out, '');
});

test('codex-hooks.json no formato que o Remote Claude aceita, apontando para o script certo', () => {
  const EVENTOS = ['PreToolUse', 'PermissionRequest', 'PostToolUse', 'PreCompact', 'PostCompact', 'SessionStart', 'UserPromptSubmit', 'SubagentStart', 'SubagentStop', 'Stop'];
  for (const [arq, script] of SCRIPTS) {
    const j = JSON.parse(fs.readFileSync(path.join(raiz, arq), 'utf8'));
    for (const [ev, grupos] of Object.entries(j.hooks)) {
      assert.ok(EVENTOS.includes(ev), `${arq}: evento ${ev}`);
      for (const g of grupos) {
        assert.deepEqual(Object.keys(g).filter((k) => !['matcher', 'hooks'].includes(k)), []);
        for (const h of g.hooks) {
          assert.deepEqual(Object.keys(h).filter((k) => !['type', 'command', 'timeout', 'async', 'statusMessage'].includes(k)), []);
          assert.equal(h.type, 'command');
          assert.ok(h.command.includes(`\${PLUGIN_ROOT}/${script.replace(/^en\//, '')}`), `${arq}: ${h.command}`);
        }
      }
    }
  }
  assert.equal(fs.readFileSync(path.join(raiz, SCRIPTS[0][1]), 'utf8'), fs.readFileSync(path.join(raiz, SCRIPTS[1][1]), 'utf8'), 'metricas.mjs pt e en iguais');
});

test('rollout incremental: lê só o trecho novo, recomeça noutro arquivo e lê só o fim acima do teto', () => {
  const dir = config();
  const f = path.join(dir, 'rollout-y.jsonl');
  fs.writeFileSync(f, tokens(1000) + '\n' + tokens(5000) + '\n');
  const a = rollout(f, undefined);
  assert.equal(a.tokens, 5000);
  assert.equal(a.offset, fs.statSync(f).size);
  fs.appendFileSync(f, compactado + N + tokens(7000) + N + PARCIAL);
  const b = rollout(f, a);
  assert.deepEqual([b.tokens, b.compactacoes], [7000, 1]);
  assert.ok(b.offset < fs.statSync(f).size, 'linha incompleta fica para a próxima leitura');
  assert.deepEqual(rollout(f, b), { ...b }, 'sem linha nova, nada muda');
  const c = rollout(f, { ...b, path: path.join(dir, 'outro.jsonl') });
  assert.deepEqual([c.tokens, c.compactacoes], [7000, 1]);
  const d = rollout(f, undefined, Buffer.byteLength(N + tokens(7000) + N + PARCIAL));
  assert.deepEqual([d.tokens, d.compactacoes], [7000, 0], 'acima do teto lê só o fim');
  assert.equal(rollout(path.join(dir, 'nao-existe.jsonl'), undefined), null);
});

test('merge --auto no comando cru: tab, aspas e lista de argumentos', () => {
  for (const c of ['gh pr merge 5\t--auto', 'gh pr merge 5 "--auto"', "gh pr merge 5 '--auto' --squash"]) assert.ok(MERGE_AUTO_CODEX.test(c), c);
  assert.ok(!MERGE_AUTO_CODEX.test('gh pr merge 5 --squash'));
  assert.equal(comandoDoTool({ command: ['gh', 'pr', 'merge', '5', '--auto'] }), 'gh pr merge 5 --auto');
  assert.equal(comandoDoTool({ command: 'ls' }), 'ls');
  assert.equal(comandoDoTool(null), '');
});

test('verbo codex falha aberto e regrava o lote@1 ao contar compactação', () => {
  const dir = config();
  const env = { CLAUDE_CONFIG_DIR: dir };
  assert.deepEqual([rodar(['codex', '--evento=prompt'], { env, stdin: '{quebrado' }).code, rodar(['codex', '--evento=xyz'], { env, stdin: '{}' }).code], [0, 0]);
  assert.equal(rodar(['gravar', '--sessao=th-2', '--estado=E', '--skill=S'], { env }).code, 0);
  const rol = path.join(dir, 'rollout-z.jsonl');
  fs.writeFileSync(rol, tokens(1000) + '\n');
  const ev = JSON.stringify({ session_id: 'th-2', prompt: 'segue', transcript_path: rol });
  rodar(['codex', '--evento=prompt'], { env, stdin: ev });
  fs.appendFileSync(rol, compactado + '\n');
  rodar(['codex', '--evento=prompt'], { env, stdin: ev });
  const st = JSON.parse(fs.readFileSync(path.join(dir, 'orquestrador', 'codex', 'th-2.json'), 'utf8'));
  assert.equal(st.rollout.offset, fs.statSync(rol).size);
  const lote = JSON.parse(fs.readFileSync(path.join(dir, 'orquestrador', 'lotes', 'th-2.json'), 'utf8'));
  assert.equal(lote.session, 'th-2');
  // Estado ilegível no disco não derruba o hook.
  fs.writeFileSync(path.join(dir, 'orquestrador', 'codex', 'th-2.json'), '{x');
  assert.equal(rodar(['codex', '--evento=prompt'], { env, stdin: ev }).code, 0);
});
