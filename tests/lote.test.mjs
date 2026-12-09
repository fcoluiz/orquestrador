// Trava o contrato `orquestrador/lote@1` e a linha `ok-merge` (docs/lote-v1.md).
// Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LICAO_MAX, LOTE_SCHEMA, OK_MERGE, OPCAO_MAX, SAVINGS_SCHEMA, lerOksMerge, validarLicoes, validarLote } from '../skills/orquestrador/scripts/metricas.mjs';

const raiz = new URL('..', import.meta.url);
const exemplo = () => JSON.parse(fs.readFileSync(new URL('docs/lote-v1.example.json', raiz), 'utf8'));

test('o exemplo do doc vale contra lote@1', () => {
  assert.equal(LOTE_SCHEMA, 'orquestrador/lote@1');
  assert.deepEqual(validarLote(exemplo()), []);
});

test('campos de @1 travados: mudar algum exige @2', () => {
  const l = exemplo();
  assert.deepEqual(Object.keys(l).sort(), ['at', 'bastoes', 'decisoes', 'estado', 'frentes', 'lang', 'metricas', 'oksMerge', 'repos', 'schema', 'session']);
  assert.deepEqual(Object.keys(l.frentes[0]).sort(), ['at', 'branch', 'dono', 'estado', 'nome', 'prs']);
  assert.deepEqual(Object.keys(l.decisoes[0]).sort(), ['contexto', 'frente', 'id', 'opcoes', 'pergunta', 'relatorio']);
  assert.deepEqual(Object.keys(l.oksMerge[0]).sort(), ['at', 'pr', 'repo', 'sha']);
  assert.deepEqual(Object.keys(l.bastoes[0]).sort(), ['entrega', 'inicio', 'passos']);
  assert.deepEqual(Object.keys(l.metricas).sort(), ['economia', 'frentes', 'pico', 'prs', 'reaproveitadas', 'sessoes', 'subagentes', 'unidade']);
  for (const k of ['at', 'bastoes', 'decisoes', 'estado', 'frentes', 'lang', 'metricas', 'oksMerge', 'repos', 'schema', 'session']) {
    const sem = exemplo();
    delete sem[k];
    assert.notDeepEqual(validarLote(sem), [], `sem ${k} não pode valer`);
  }
});

test('campo novo não quebra @1 (campos só crescem)', () => {
  const l = exemplo();
  l.novo = 1;
  l.frentes[0].novo = 'x';
  assert.deepEqual(validarLote(l), []);
});

test('valores fora do formato são recusados', () => {
  const casos = [
    (l) => { l.schema = 'orquestrador/lote@2'; },
    (l) => { l.frentes[0].estado = 'feita'; },
    (l) => { l.frentes[0].prs = ['orquestrador#6']; },
    (l) => { l.frentes[0].branch = 'a b'; },
    (l) => { l.frentes[0].dono = 'x y'; },
    (l) => { l.oksMerge[0].sha = 'c6bfd5e0a1b2'; },
    (l) => { l.oksMerge[0].repo = 'Fcoluiz/Orquestrador'; },
    (l) => { l.repos = ['sem-barra']; },
    (l) => { l.metricas.unidade = 'k'; },
    (l) => { l.at = -1; },
  ];
  for (const mudar of casos) {
    const l = exemplo();
    mudar(l);
    assert.notDeepEqual(validarLote(l), [], String(mudar));
  }
});

test('ok-merge: só a linha exata, uma por PR', () => {
  assert.deepEqual(lerOksMerge('ok-merge fcoluiz/Orquestrador#6@c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90\n  ok-merge fcoluiz/context-tools#151@6570166aaaaabbbbbccccdddddeeeeefffff0000  \n'), [
    { repo: 'fcoluiz/orquestrador', pr: 6, sha: 'c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90' },
    { repo: 'fcoluiz/context-tools', pr: 151, sha: '6570166aaaaabbbbbccccdddddeeeeefffff0000' },
  ]);
  for (const ruim of [
    'ok-merge fcoluiz/orquestrador#6@c6bfd5e0a1b2', // sha curto (12)
    'ok-merge fcoluiz/orquestrador#6@C6BFD5E0A1B2C3D4E5F60718293A4B5C6D7E8F90', // maiúsculas
    'ok-merge fcoluiz/orquestrador#6', // sem sha
    'ok merge fcoluiz/orquestrador#6@c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90',
    'pode mesclar: ok-merge fcoluiz/orquestrador#6@c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90', // no meio da frase
    'ok-merge fcoluiz/orquestrador#6@c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90 e o #7',
  ]) {
    assert.equal(OK_MERGE.test(ruim.trim()), false, ruim);
    assert.deepEqual(lerOksMerge(ruim), [], ruim);
  }
});

test('as duas edições levam o mesmo metricas.mjs', () => {
  const pt = fs.readFileSync(new URL('skills/orquestrador/scripts/metricas.mjs', raiz), 'utf8');
  const en = fs.readFileSync(new URL('en/skills/orchestrator/scripts/metricas.mjs', raiz), 'utf8');
  assert.equal(en, pt);
});

// O escritor: o script, com pasta de configuração temporária, como a principal o roda.
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const SCRIPT = fileURLToPath(new URL('skills/orquestrador/scripts/metricas.mjs', raiz));
const SHA = 'c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90';

function principal(id = 'principal-teste') {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-lote-'));
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], {
    encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_SESSION_ID: id },
  });
  const lote = path.join(config, 'orquestrador', 'lotes', `${id}.json`);
  const registro = path.join(config, 'orquestrador', 'sessoes', `${id}.json`);
  return { config, run, lote, registro, ler: () => JSON.parse(fs.readFileSync(lote, 'utf8')) };
}

test('escritor: cada verbo regrava um lote@1 válido; fim apaga', () => {
  const p = principal();
  try {
    assert.equal(p.run('gravar', '--frentes=2', '--sessoes=3', '--pico=120', '--bastao=240:40:12', '--repos=fcoluiz/orquestrador', '--estado=C:/n/estado.md').status, 0);
    assert.deepEqual(validarLote(p.ler()), []);
    assert.equal(p.ler().metricas.economia.bastao, 2400);

    const f = p.run('frente', '--nome=formatos', '--estado=ativa', '--dono=local_abc', '--branch=feat/x', '--prs=fcoluiz/Orquestrador#6');
    assert.equal(f.status, 0, f.stderr);
    assert.equal(p.run('frente', '--nome=formatos', '--estado=concluida').status, 0, 'opção omitida mantém o valor');
    assert.equal(p.run('decisao', '--frente=formatos', '--pergunta=Sidecar?', '--opcoes=sim|não').stdout.trim(), 'D1');
    const ok = p.run('ok-merge', `--linha=ok-merge fcoluiz/orquestrador#6@${'a'.repeat(40)}
ok-merge fcoluiz/orquestrador#6@${SHA}`);
    assert.match(ok.stdout, /#6 @c6bfd5e/, 'várias linhas; o mesmo PR fica com o último SHA');
    assert.equal(ok.status, 0, ok.stderr);
    // gravar de novo (a principal roda a cada atualização) não perde frentes nem oks
    assert.equal(p.run('gravar', '--frentes=2', '--sessoes=4', '--prs=1').status, 0);

    const l = p.ler();
    assert.deepEqual(validarLote(l), []);
    assert.equal(l.session, 'principal-teste');
    assert.equal(l.estado, 'C:/n/estado.md');
    assert.deepEqual(l.repos, ['fcoluiz/orquestrador']);
    assert.equal(l.frentes.length, 1);
    assert.deepEqual({ ...l.frentes[0], at: 0 }, { nome: 'formatos', dono: 'local_abc', estado: 'concluida', branch: 'feat/x', prs: ['fcoluiz/orquestrador#6'], at: 0 });
    assert.deepEqual(l.decisoes.map((d) => d.id), ['D1']);
    assert.deepEqual(l.oksMerge.map((o) => [o.repo, o.pr, o.sha]), [['fcoluiz/orquestrador', 6, SHA]]);
    assert.equal(l.metricas.sessoes, 4);

    assert.equal(p.run('decidiu', '--id=D1').status, 0);
    assert.deepEqual(p.ler().decisoes, []);

    // O registro segue o contrato de sempre: `at` recente e a faixa responde.
    assert.ok(Date.now() - JSON.parse(fs.readFileSync(p.registro, 'utf8')).at < 60000);
    assert.match(p.run('faixa', '--session=principal-teste').stdout, /"text"/);

    assert.equal(p.run('fim').status, 0);
    assert.ok(!fs.existsSync(p.lote) && !fs.existsSync(p.registro));
  } finally {
    fs.rmSync(p.config, { recursive: true, force: true });
  }
});

test('escritor: entrada fora do formato é recusada e não toca o lote', () => {
  const p = principal();
  try {
    assert.notEqual(p.run('frente', '--nome=x', '--estado=ativa').status, 0, 'sem registro não há lote');
    assert.equal(p.run('gravar', '--frentes=1').status, 0);
    const antes = fs.readFileSync(p.lote, 'utf8');
    for (const args of [
      ['frente', '--nome=x', '--estado=feita'],
      ['frente', '--nome=x', '--estado=ativa', '--prs=orquestrador#6'],
      ['frente', '--nome=x', '--estado=ativa', '--branch=a b'],
      ['frente', '--estado=ativa'],
      ['ok-merge', '--linha=ok-merge fcoluiz/orquestrador#6@c6bfd5e0a1b2'],
      ['ok-merge', `--linha=pode mesclar ok-merge fcoluiz/orquestrador#6@${SHA}`],
    ]) {
      assert.equal(p.run(...args).status, 1, args.join(' '));
      assert.equal(fs.readFileSync(p.lote, 'utf8'), antes, args.join(' '));
    }
  } finally {
    fs.rmSync(p.config, { recursive: true, force: true });
  }
});

test('savings@1: grava só o delta, em tokens, uma vez por subida', () => {
  const p = principal();
  const f = path.join(p.config, 'orquestrador', 'savings', 'principal-teste.jsonl');
  const linhas = () => fs.readFileSync(f, 'utf8').trim().split('\n').map((l) => JSON.parse(l));
  try {
    assert.equal(p.run('gravar', '--reaproveitadas=1', '--bastao=240:40:12').status, 0);
    let l = linhas();
    assert.deepEqual(l.map((x) => [x.kind, x.tokens]), [['piso', 85000], ['bastao', 2400000]]);
    for (const x of l) {
      assert.deepEqual(Object.keys(x).sort(), ['at', 'basis', 'kind', 'lote', 'schema', 'session', 'source', 'tokens']);
      assert.equal(x.schema, SAVINGS_SCHEMA);
      assert.equal(x.schema, 'savings@1');
      assert.equal(x.session, 'principal-teste');
      assert.equal(x.source, 'orquestrador');
      assert.equal(x.basis, 'estimate');
      assert.match(x.at, /^\d{4}-\d{2}-\d{2}T[\d:.]+(Z|[+-]\d{2}:\d{2})$/);
    }
    assert.ok(fs.readFileSync(f, 'utf8').split('\n').every((s) => Buffer.byteLength(s) <= 1024));

    // Mesmos números, outro verbo que regrava o lote, ou economia que cai: nenhuma linha nova.
    assert.equal(p.run('gravar', '--reaproveitadas=1', '--bastao=240:40:12').status, 0);
    assert.equal(p.run('frente', '--nome=x', '--estado=ativa').status, 0);
    assert.equal(p.run('gravar', '--reaproveitadas=1').status, 0);
    assert.equal(linhas().length, 2);

    // Volta a subir: só o que passa do já gravado.
    assert.equal(p.run('gravar', '--reaproveitadas=2', '--bastao=240:40:13').status, 0);
    l = linhas();
    assert.deepEqual(l.slice(2).map((x) => [x.kind, x.tokens]), [['piso', 85000], ['bastao', 200000]]);
    assert.equal(p.ler().metricas.economia.total, 2 * 85 + 2600, 'lote@1 segue em k e acumulado');
    assert.equal(new Set(l.map((x) => x.lote)).size, 1, 'mesmo lote em todas as linhas');

    // Linha que o leitor do RC ignora não conta como gravada.
    fs.appendFileSync(f, JSON.stringify({ ...l[0], session: 'outra', tokens: 9_000_000 }) + '\n');
    fs.appendFileSync(f, JSON.stringify({ ...l[0], tokens: -5 }) + '\n');
    assert.equal(p.run('gravar', '--reaproveitadas=3', '--bastao=240:40:13').status, 0);
    assert.deepEqual(linhas().slice(6).map((x) => [x.kind, x.tokens]), [['piso', 85000]]);

    // fim + lote novo na mesma sessão, com números menores: começa do zero.
    assert.equal(p.run('fim').status, 0);
    assert.equal(p.run('gravar', '--reaproveitadas=1').status, 0);
    const novo = linhas().slice(7);
    assert.deepEqual(novo.map((x) => [x.kind, x.tokens]), [['piso', 85000]]);
    assert.notEqual(novo[0].lote, l[0].lote);
  } finally {
    fs.rmSync(p.config, { recursive: true, force: true });
  }
});

test('escritor: o lote não entra na varredura de outras principais (--repos em comum)', () => {
  const a = principal('principal-a');
  try {
    assert.equal(a.run('gravar', '--repos=fcoluiz/orquestrador').status, 0);
    assert.deepEqual(fs.readdirSync(path.join(a.config, 'orquestrador', 'sessoes')), ['principal-a.json']);
    const faixa = JSON.parse(a.run('faixa', '--session=principal-a').stdout);
    assert.equal(faixa.outroLote, '', 'o próprio lote@1 não pode parecer outra principal');
  } finally {
    fs.rmSync(a.config, { recursive: true, force: true });
  }
});

test('decisao: erro diz o campo e o limite; opção de até OPCAO_MAX passa', () => {
  assert.ok(OPCAO_MAX >= 80 && OPCAO_MAX <= 300, 'botões do Remote Claude aceitam até 300');
  const p = principal();
  try {
    assert.equal(p.run('gravar', '--frentes=1').status, 0);
    const longa = 'x'.repeat(OPCAO_MAX + 1);
    const r = p.run('decisao', '--frente=f', '--pergunta=P?', `--opcoes=sim|${longa}`);
    assert.equal(r.status, 1);
    assert.equal(r.stderr.trim(), `--opcoes[1]: máximo ${OPCAO_MAX} caracteres (recebeu ${OPCAO_MAX + 1})`);
    assert.match(p.run('decisao', '--frente=f', '--pergunta=P?', '--opcoes=só uma').stderr, /--opcoes: de 2 a 4 .*recebeu 1/);
    assert.match(p.run('decisao', '--frente=f', '--pergunta=P?', '--opcoes=a|b').stdout, /^D1/, 'sem erro');
    assert.match(p.run('decisao', '--frente=f', `--pergunta=${'p'.repeat(241)}`, '--opcoes=a|b').stderr, /--pergunta: máximo 240 caracteres \(recebeu 241\)/);
    const ok = p.run('decisao', '--frente=f', '--pergunta=P?', `--opcoes=${'y'.repeat(OPCAO_MAX)}|não`);
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(validarLote(p.ler()), []);
  } finally {
    fs.rmSync(p.config, { recursive: true, force: true });
  }
});

test('decisao: a edição en dá o mesmo erro em inglês', () => {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-lote-'));
  const run = (...a) => spawnSync(process.execPath, [fileURLToPath(new URL('en/skills/orchestrator/scripts/metricas.mjs', raiz)), ...a], {
    encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_SESSION_ID: 'principal-en' },
  });
  try {
    assert.equal(run('gravar', '--frentes=1').status, 0);
    const r = run('decisao', '--frente=f', '--pergunta=Q?', `--opcoes=${'x'.repeat(OPCAO_MAX + 5)}|no`);
    assert.equal(r.stderr.trim(), `--opcoes[0]: at most ${OPCAO_MAX} characters (got ${OPCAO_MAX + 5})`);
  } finally {
    fs.rmSync(config, { recursive: true, force: true });
  }
});

test('validarLicoes: lição genérica passa; tamanho, quantidade e dado sensível são recusados', () => {
  const l = (text, extra = {}) => ({ text, lang: 'pt', kind: 'armadilha', ...extra });
  const ok = [
    'Abra worktrees um de cada vez: a base local defasada vira PR com conflito.',
    'Use pt/en, CLI/desktop e e/ou em textos de 2.5 versões, git worktree add -b x, sem problema.',
  ];
  for (const t of ok) assert.deepEqual(validarLicoes([l(t)]), [], t);
  assert.deepEqual(validarLicoes([l('x'.repeat(LICAO_MAX), { kind: 'limite-do-app', lang: 'en' })]), []);
  const ruins = {
    tamanho: ['curta', 'x'.repeat(LICAO_MAX + 1)],
    caminho: ['Edite o arquivo em C:\\Users\\dono\\app antes de abrir a sessão.', 'O log fica em /var/log/app e cresce sem rotação nenhuma.', 'Configure ~/.bashrc antes de abrir a sessão filha nova.'],
    'e-mail': ['Mande o relatório para alguem@empresa.com.br no fim do lote.'],
    url: ['Veja https://exemplo.dev/doc antes de abrir a sessão filha.'],
    ipv4: ['O servidor de teste responde em 192.168.0.10 e cai à noite.'],
    token: ['A chave sk-abcdef123456 vazou no relatório da filha nova.', 'Use ghp_abcdef123456 no push quando o gh pedir login.', 'O bot xoxb-1234-abcd posta no canal errado às vezes.', 'A conta AKIAIOSFODNN7EXAMPLE tem acesso amplo demais.', 'O segredo aZ9kQ2xL7pW4rT8yU1vB3nM6 ficou no histórico do git.'],
  };
  for (const [tipo, textos] of Object.entries(ruins)) {
    for (const t of textos) {
      const p = validarLicoes([l(t)]);
      assert.equal(p.length >= 1, true, `${tipo}: ${t}`);
      if (tipo !== 'tamanho') assert.match(p.map((x) => x.motivo).join(' '), new RegExp(`\(${tipo}\)`), t);
    }
  }
  assert.notDeepEqual(validarLicoes([]), []);
  assert.notDeepEqual(validarLicoes(Array.from({ length: 6 }, () => l(ok[0]))), []);
  assert.notDeepEqual(validarLicoes([l(ok[0], { kind: 'outro' })]), []);
  assert.notDeepEqual(validarLicoes([l(ok[0], { lang: 'es' })]), []);
});

test('licoes: imprime o input de suggest_lessons ou lista os problemas com exit 1', () => {
  const p = principal();
  try {
    const versao = JSON.parse(fs.readFileSync(new URL('.claude-plugin/plugin.json', raiz), 'utf8')).version;
    const r = p.run('licoes', '--texto=Abra worktrees um de cada vez para não herdar base defasada.', '--limite=O card de pergunta aceita no máximo quatro opções.');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {
      plugin: 'orquestrador',
      pluginVersion: versao,
      lessons: [
        { text: 'Abra worktrees um de cada vez para não herdar base defasada.', lang: 'pt', kind: 'armadilha' },
        { text: 'O card de pergunta aceita no máximo quatro opções.', lang: 'pt', kind: 'limite-do-app' },
      ],
    });
    const arq = path.join(p.config, 'licoes.json');
    fs.writeFileSync(arq, JSON.stringify([{ text: 'Never run an install over a borrowed dependency folder.', lang: 'en' }, 'curta']));
    const ruim = p.run('licoes', `--arquivo=${arq}`);
    assert.equal(ruim.status, 1);
    assert.equal(ruim.stdout, '');
    assert.match(ruim.stderr, /^\[1\] texto: de 20 a 600 caracteres \(recebeu 5\)$/m);
    assert.doesNotMatch(ruim.stderr, /\[0\]/);
    assert.match(p.run('licoes').stderr, /lições: de 1 a 5 \(recebeu 0\)/);
  } finally {
    fs.rmSync(p.config, { recursive: true, force: true });
  }
});
