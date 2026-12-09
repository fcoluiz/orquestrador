// Troca da principal pelo host (ORQUESTRADOR_HOST_ROLLOVER=1): `handoff`, `assumir --de` e as
// travas que deixam de compactar.
// Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { escrever, hostTroca, notasDoPrompt, validarLote } from '../skills/orquestrador/scripts/metricas.mjs';

const SCRIPT = fileURLToPath(new URL('../skills/orquestrador/scripts/metricas.mjs', import.meta.url));
const T = { ORQUESTRADOR_HOST_ROLLOVER: '1' };
const SHA = 'c6bfd5e0a1b2c3d4e5f60718293a4b5c6d7e8f90';

function maquina() {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-troca-'));
  const run = (id, args, env = {}) => spawnSync(process.execPath, [SCRIPT, ...args], {
    encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_SESSION_ID: id, CODEX_THREAD_ID: '', ORQUESTRADOR_HOST_ROLLOVER: '', ...env },
  });
  const reg = (id) => path.join(config, 'orquestrador', 'sessoes', `${id}.json`);
  const lote = (id) => path.join(config, 'orquestrador', 'lotes', `${id}.json`);
  const ler = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  return { config, run, reg, lote, ler, fim: () => fs.rmSync(config, { recursive: true, force: true }) };
}

// Uma principal com lote no meio: frentes, decisão na fila, ok de merge, repos e compactarEm.
function lote(m, id = 'antiga') {
  assert.equal(m.run(id, ['gravar', '--frentes=2', '--sessoes=3', '--pico=150', '--repos=fcoluiz/orquestrador',
    '--estado=C:/notas/lote-x/estado.md', '--skill=C:/plugin/SKILL.md', '--compactar-em=180']).status, 0);
  assert.equal(m.run(id, ['frente', '--nome=troca', '--estado=ativa', '--dono=local_a', '--branch=feat/x', '--prs=fcoluiz/orquestrador#17']).status, 0);
  assert.equal(m.run(id, ['frente', '--nome=velha', '--estado=concluida']).status, 0);
  assert.equal(m.run(id, ['decisao', '--frente=troca', '--pergunta=Mesclar?', '--opcoes=sim|não']).stdout.trim(), 'D1');
  assert.equal(m.run(id, ['ok-merge', `--linha=ok-merge fcoluiz/orquestrador#17@${SHA}`]).status, 0);
}

test('handoff: bloco com caminhos, frentes abertas, fila e oks; sem registro é erro', () => {
  const m = maquina();
  try {
    assert.equal(m.run('antiga', ['handoff']).status, 1, 'sem registro');
    lote(m);
    const r = m.run('antiga', ['handoff', '--ultimo=esperando o CI do #17']);
    assert.equal(r.status, 0, r.stderr);
    const out = r.stdout;
    assert.match(out, /^\[orquestrador\] handoff da principal antiga$/m);
    assert.match(out, /^skill: C:\/plugin\/SKILL\.md$/m);
    assert.ok(out.includes(`script: ${SCRIPT}`));
    assert.match(out, /^estado do lote: C:\/notas\/lote-x\/estado\.md$/m);
    assert.match(out, /^pasta de notas: C:\/notas\/lote-x$/m);
    assert.match(out, /^repos: fcoluiz\/orquestrador$/m);
    assert.match(out, /^frentes abertas \(1\):\n- troca · ativa · dono local_a · feat\/x · fcoluiz\/orquestrador#17$/m);
    assert.ok(!out.includes('velha'), 'frente concluída não entra');
    assert.match(out, /^- D1 \[troca\] Mesclar\?$/m);
    assert.ok(out.includes(`- fcoluiz/orquestrador#17 @${SHA}`));
    assert.match(out, /^última coisa feita: esperando o CI do #17$/m);
  } finally {
    m.fim();
  }
});

test('assumir: move registro e lote@1, troca session, mantém a fila e soma trocas', () => {
  const m = maquina();
  try {
    lote(m);
    const antes = m.ler(m.reg('antiga'));
    const r = m.run('nova', ['assumir', '--de=antiga'], T);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /antiga → nova \(1 frentes abertas, 1 decisões na fila\)/);
    assert.ok(!fs.existsSync(m.reg('antiga')) && !fs.existsSync(m.lote('antiga')), 'o antigo some');
    const reg = m.ler(m.reg('nova'));
    assert.equal(reg.trocas, 1);
    assert.equal(reg.assumidoDe, 'antiga');
    assert.ok(reg.at >= antes.at);
    for (const k of ['decisoes', 'proxDecisao', 'repos', 'compactarEm', 'estado', 'skill', 'frentesLote', 'oksMerge', 'pico', 'sessoes']) {
      assert.deepEqual(reg[k], antes[k], k);
    }
    const l = m.ler(m.lote('nova'));
    assert.deepEqual(validarLote(l), []);
    assert.equal(l.session, 'nova');
    assert.deepEqual(l.decisoes.map((d) => d.id), ['D1']);
    // A nova segue a numeração e a faixa responde pelo id novo.
    assert.equal(m.run('nova', ['decisao', '--frente=troca', '--pergunta=Outra?', '--opcoes=a|b']).stdout.trim(), 'D2');
    assert.match(m.run('nova', ['faixa', '--session=nova']).stdout, /"text"/);
    assert.equal(m.run('nova', ['faixa', '--session=antiga']).stdout, '');
  } finally {
    m.fim();
  }
});

test('assumir: repetir não muda nada; queda no meio termina o que faltou', () => {
  const m = maquina();
  try {
    lote(m);
    assert.equal(m.run('nova', ['assumir', '--de=antiga'], T).status, 0);
    const depois = fs.readFileSync(m.reg('nova'), 'utf8');
    const r = m.run('nova', ['assumir', '--de=antiga'], T);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /já foi assumida por nova/);
    assert.equal(fs.readFileSync(m.reg('nova'), 'utf8'), depois, 'segunda vez não regrava');

    // Queda depois de gravar o novo e antes de apagar o antigo: o antigo volta a existir.
    const m2 = maquina();
    try {
      lote(m2);
      const original = fs.readFileSync(m2.reg('antiga'), 'utf8');
      assert.equal(m2.run('nova', ['assumir', '--de=antiga'], T).status, 0);
      fs.writeFileSync(m2.reg('antiga'), original);
      const r2 = m2.run('nova', ['assumir', '--de=antiga'], T);
      assert.equal(r2.status, 0, r2.stderr);
      assert.ok(!fs.existsSync(m2.reg('antiga')));
      assert.equal(m2.ler(m2.reg('nova')).trocas, 1, 'não conta outra troca');
      // Queda entre apagar o registro antigo e o lote antigo: o lote que sobrou é limpo.
      fs.writeFileSync(m2.lote('antiga'), '{}');
      assert.equal(m2.run('nova', ['assumir', '--de=antiga'], T).status, 0);
      assert.ok(!fs.existsSync(m2.lote('antiga')));
    } finally {
      m2.fim();
    }
  } finally {
    m.fim();
  }
});

test('assumir: id inexistente sai sem erro; id inválido, o próprio id e conflito são recusados', () => {
  const m = maquina();
  try {
    const r = m.run('nova', ['assumir', '--de=nao-existe'], T);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /nao-existe não tem registro de principal/);
    assert.ok(!fs.existsSync(m.reg('nova')), 'não cria registro do nada');

    for (const de of ['', '../x', 'a b']) assert.equal(m.run('nova', ['assumir', `--de=${de}`], T).status, 1, `--de=${de}`);
    assert.equal(m.run('nova', ['assumir'], T).status, 1, 'sem --de');
    assert.equal(m.run('', ['assumir', '--de=antiga'], T).status, 1, 'sem id da sessão');

    lote(m);
    assert.equal(m.run('antiga', ['assumir', '--de=antiga'], T).status, 1, 'o próprio id');

    // A nova já gravou o próprio lote antes do assumir: nada é movido.
    assert.equal(m.run('nova', ['gravar', '--frentes=1']).status, 0);
    const outro = fs.readFileSync(m.reg('nova'), 'utf8');
    const c = m.run('nova', ['assumir', '--de=antiga'], T);
    assert.equal(c.status, 1);
    assert.match(c.stderr, /já tem registro próprio/);
    assert.equal(fs.readFileSync(m.reg('nova'), 'utf8'), outro);
    assert.ok(fs.existsSync(m.reg('antiga')) && fs.existsSync(m.lote('antiga')));

    // Registro antigo ilegível: erro, nada apagado.
    fs.writeFileSync(m.reg('quebrada'), '{x');
    assert.equal(m.run('outra', ['assumir', '--de=quebrada'], T).status, 1);
    assert.ok(fs.existsSync(m.reg('quebrada')));
  } finally {
    m.fim();
  }
});

test('assumir: o host desfaz com --de=<nova> na antiga, sem contar troca', () => {
  const m = maquina();
  try {
    lote(m);
    assert.equal(m.run('nova', ['assumir', '--de=antiga'], T).status, 0);
    const r = m.run('antiga', ['assumir', '--de=nova'], T);
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!fs.existsSync(m.reg('nova')) && !fs.existsSync(m.lote('nova')));
    assert.equal(m.ler(m.reg('antiga')).trocas, 0);
    assert.equal(m.ler(m.lote('antiga')).session, 'antiga');
    assert.deepEqual(m.ler(m.reg('antiga')).decisoes.map((d) => d.id), ['D1']);
  } finally {
    m.fim();
  }
});

test('com ORQUESTRADOR_HOST_ROLLOVER=1 a faixa e o hook do Codex não compactam', () => {
  assert.equal(hostTroca({ ORQUESTRADOR_HOST_ROLLOVER: '1' }), true);
  assert.equal(hostTroca({ ORQUESTRADOR_HOST_ROLLOVER: '0' }), false);
  assert.equal(hostTroca({}), false);

  const m = maquina();
  try {
    lote(m);
    const normal = JSON.parse(m.run('antiga', ['faixa', '--session=antiga']).stdout);
    assert.equal(normal.compactarEm, 180);
    assert.match(normal.detail, /compacta em 180k/);
    const troca = JSON.parse(m.run('antiga', ['faixa', '--session=antiga'], { ORQUESTRADOR_HOST_ROLLOVER: '1' }).stdout);
    assert.equal(troca.compactarEm, 0);
    assert.ok(!/compacta em/.test(troca.detail));
    assert.equal(troca.text, normal.text);
  } finally {
    m.fim();
  }

  const reg = { compactarEm: 200, decisoes: [] };
  const r = { tokens: 250000, compactacoes: 0 };
  const sem = notasDoPrompt({ id: 'x', prompt: 'segue', m: { ...reg }, st: {}, r });
  assert.ok(sem.some((n) => n.includes('compacta em 200k')));
  const com = notasDoPrompt({ id: 'x', prompt: 'segue', m: { ...reg }, st: {}, r, troca: true });
  assert.deepEqual(com, []);
});

test('faixa.tsx (pt e en) não compacta com ORQUESTRADOR_HOST_ROLLOVER=1', () => {
  for (const f of ['../hooks/faixa.tsx', '../en/hooks/faixa.tsx']) {
    const src = fs.readFileSync(new URL(f, import.meta.url), 'utf8');
    assert.match(src, /process\.env\?\.ORQUESTRADOR_HOST_ROLLOVER === '1'/, f);
    assert.match(src, /if \(compactando \|\| !d\.compactarEm \|\| HOST_TROCA\) return/, f);
  }
});

test('assumir segue idempotente depois do gravar da sucessora; gravar mantém trocas e assumidoDe', () => {
  const m = maquina();
  try {
    lote(m, 'old1');
    assert.equal(m.run('new1', ['assumir', '--de=old1'], T).status, 0);
    assert.equal(m.run('new1', ['gravar', '--frentes=3']).status, 0);
    const reg = m.ler(m.reg('new1'));
    assert.equal(reg.trocas, 1);
    assert.equal(reg.assumidoDe, 'old1');
    const r = m.run('new1', ['assumir', '--de=old1'], T);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /já foi assumida por new1/);
    // O desfazer depois do gravar ainda subtrai.
    assert.equal(m.run('old1', ['assumir', '--de=new1'], T).status, 0);
    assert.equal(m.ler(m.reg('old1')).trocas, 0);
  } finally {
    m.fim();
  }
});

test('assumir sem ORQUESTRADOR_HOST_ROLLOVER=1 é recusado e não toca a principal viva', () => {
  const m = maquina();
  try {
    lote(m, 'viva');
    const antes = fs.readFileSync(m.reg('viva'), 'utf8');
    const r = m.run('intrusa', ['assumir', '--de=viva']);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /ORQUESTRADOR_HOST_ROLLOVER=1/);
    assert.equal(fs.readFileSync(m.reg('viva'), 'utf8'), antes);
    assert.ok(!fs.existsSync(m.reg('intrusa')));
  } finally {
    m.fim();
  }
});

test('gravação atômica: nenhum temporário sobra; aviso de registro sem "compacta" com a troca', () => {
  const m = maquina();
  try {
    lote(m);
    assert.equal(m.run('antiga', ['compactou', '--session=antiga']).status, 0);
    for (const d of ['sessoes', 'lotes']) {
      assert.deepEqual(fs.readdirSync(path.join(m.config, 'orquestrador', d)).filter((x) => x.endsWith('.tmp')), [], d);
    }
    const handoff = m.run('antiga', ['handoff']).stdout;
    assert.match(handoff, /o que cada frente espera, bastões e cards pendentes, palavras do dono: no estado do lote/);
    const normal = m.run('x', ['registro', '--session=sem-registro']).stdout;
    assert.match(normal, /compactação automática em 200k/);
    assert.match(normal, /ela compacta/);
    const troca = m.run('x', ['registro', '--session=sem-registro'], T).stdout;
    assert.ok(!/compact/.test(troca), troca);
    assert.match(troca, /quem a troca é o host/);
  } finally {
    m.fim();
  }
});

test('escrever: rename bloqueado no Windows tenta de novo e, por fim, escreve direto', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-escrever-'));
  try {
    const f = path.join(tmpDir, 'r.json');
    const erro = (code) => Object.assign(new Error(code), { code });
    // Bloqueado duas vezes, depois o rename passa.
    let falhas = 2;
    let renames = 0;
    escrever(f, { a: 1 }, { ...fs, renameSync: (a, b) => { renames++; if (falhas-- > 0) throw erro('EPERM'); fs.renameSync(a, b); } });
    assert.equal(renames, 3);
    assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { a: 1 });
    // Sempre bloqueado: cai na escrita direta e não deixa temporário.
    renames = 0;
    escrever(f, { a: 2 }, { ...fs, renameSync: () => { renames++; throw erro('EBUSY'); } });
    assert.equal(renames, 5);
    assert.deepEqual(JSON.parse(fs.readFileSync(f, 'utf8')), { a: 2 });
    assert.deepEqual(fs.readdirSync(tmpDir).filter((x) => x.endsWith('.tmp')), []);
    // Outro erro não é engolido.
    assert.throws(() => escrever(f, { a: 3 }, { ...fs, renameSync: () => { throw erro('ENOENT'); } }), /ENOENT/);
    const semTmp = () => assert.deepEqual(fs.readdirSync(tmpDir).filter((x) => x.endsWith('.tmp')), []);
    semTmp();
    // A escrita direta de reserva falha: o erro sobe e o temporário não fica.
    assert.throws(() => escrever(f, { a: 4 }, {
      ...fs,
      renameSync: () => { throw erro('EPERM'); },
      writeFileSync: (x, t) => { if (x === f) throw erro('EACCES'); fs.writeFileSync(x, t); },
    }), /EACCES/);
    semTmp();
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('savings@1 na troca: a sucessora só lança o que passar do que a antiga já gravou; desfazer não duplica', () => {
  const m = maquina();
  const T = { ORQUESTRADOR_HOST_ROLLOVER: '1' };
  const tokens = (id) => {
    const f = path.join(m.config, 'orquestrador', 'savings', `${id}.jsonl`);
    if (!fs.existsSync(f)) return 0;
    return fs.readFileSync(f, 'utf8').trim().split('\n').reduce((s, l) => s + JSON.parse(l).tokens, 0);
  };
  try {
    assert.equal(m.run('antiga', ['gravar', '--reaproveitadas=1', '--bastao=240:40:12']).status, 0);
    const antes = tokens('antiga');
    assert.ok(antes > 0);
    assert.equal(m.run('nova', ['assumir', '--de=antiga'], T).status, 0);
    assert.equal(tokens('nova'), 0, 'assumir não relança');
    assert.equal(m.run('nova', ['gravar', '--reaproveitadas=1', '--bastao=240:40:12'], T).status, 0);
    assert.equal(tokens('nova'), 0, 'mesmos números depois da troca');
    assert.equal(m.run('nova', ['gravar', '--reaproveitadas=2', '--bastao=240:40:12'], T).status, 0);
    assert.equal(tokens('nova'), 85000, 'só a subida');
    // O host desfaz: a antiga volta e não relança o que a nova gravou.
    assert.equal(m.run('antiga', ['assumir', '--de=nova'], T).status, 0);
    assert.equal(m.run('antiga', ['gravar', '--reaproveitadas=2', '--bastao=240:40:12'], T).status, 0);
    assert.equal(tokens('antiga') + tokens('nova'), antes + 85000);
  } finally {
    m.fim();
  }
});
