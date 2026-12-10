// Triagem (`comum`) e divisão de assunto numa principal nova (`dividir`, docs/divisao-v1.md).
// Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DIVISAO_SCHEMA, validarDivisao } from '../skills/orquestrador/scripts/metricas.mjs';

const SCRIPT = fileURLToPath(new URL('../skills/orquestrador/scripts/metricas.mjs', import.meta.url));
const EXEMPLO = new URL('../docs/divisao-v1.example.json', import.meta.url);

function maquina(id = 'principal-a') {
  const config = fs.mkdtempSync(path.join(os.tmpdir(), 'orq-div-'));
  const run = (...a) => spawnSync(process.execPath, [SCRIPT, ...a], {
    encoding: 'utf8', env: { ...process.env, CLAUDE_CONFIG_DIR: config, CLAUDE_CODE_SESSION_ID: id, CODEX_THREAD_ID: '', ORQUESTRADOR_HOST_ROLLOVER: '' },
  });
  const orq = (...p) => path.join(config, 'orquestrador', ...p);
  const ler = (f) => JSON.parse(fs.readFileSync(f, 'utf8'));
  return { config, run, orq, ler, fim: () => fs.rmSync(config, { recursive: true, force: true }) };
}

test('o exemplo do doc vale contra divisao@1', () => {
  const d = JSON.parse(fs.readFileSync(EXEMPLO, 'utf8'));
  assert.equal(DIVISAO_SCHEMA, 'orquestrador/divisao@1');
  assert.deepEqual(validarDivisao(d), []);
  for (const estraga of [
    (x) => { x.schema = 'orquestrador/divisao@2'; },
    (x) => { x.assunto = 'Com Espaço'; },
    (x) => { x.frentes = []; },
    (x) => { x.prompt = 'sem a skill na primeira linha'; },
    (x) => { x.repos = ['sem-barra']; },
  ]) {
    const x = structuredClone(d);
    estraga(x);
    assert.notDeepEqual(validarDivisao(x), [], JSON.stringify(x).slice(0, 80));
  }
});

test('comum: apaga o lote e cala o aviso de registro; gravar desfaz a marca', () => {
  const m = maquina();
  try {
    assert.equal(m.run('gravar', '--estado=E', '--skill=S').status, 0);
    const r = m.run('comum');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(fs.existsSync(m.orq('sessoes', 'principal-a.json')), false);
    assert.equal(fs.existsSync(m.orq('lotes', 'principal-a.json')), false);
    assert.equal(m.run('registro', '--session=principal-a').stdout, '');
    // Outra sessão sem registro e sem marca continua recebendo o aviso.
    assert.match(m.run('registro', '--session=outra').stdout, /gravar/);
    assert.equal(m.run('gravar', '--estado=E').status, 0);
    assert.equal(fs.existsSync(m.orq('comuns', 'principal-a.json')), false);
  } finally {
    m.fim();
  }
});

test('dividir: grava divisao@1, tira do lote só as frentes da fila e recusa frente viva', () => {
  const m = maquina();
  try {
    const notas = path.join(m.config, 'notas');
    fs.mkdirSync(notas);
    assert.equal(m.run('gravar', `--estado=${path.join(notas, 'estado.md')}`, '--repos=fcoluiz/orquestrador').status, 0);
    assert.equal(m.run('frente', '--nome=viva', '--estado=ativa').status, 0);
    assert.equal(m.run('frente', '--nome=espera', '--estado=fila').status, 0);
    const brief = path.join(notas, 'divisao-docs.md');
    fs.writeFileSync(brief, '# Lote docs\n\nPedido do dono: "separar a documentação".\n');

    const viva = m.run('dividir', '--assunto=docs', '--titulo=Docs', '--frentes=viva', `--brief=${brief}`);
    assert.equal(viva.status, 1);
    assert.match(viva.stderr, /viva/);

    const fora = m.run('dividir', '--assunto=docs', '--titulo=Docs', '--frentes=espera,nova', `--brief=${brief}`);
    assert.equal(fora.status, 1);
    assert.match(fora.stderr, /nova/);

    const ok = m.run('dividir', '--assunto=docs', '--titulo=Documentação', '--frentes=espera', `--brief=${brief}`);
    assert.equal(ok.status, 0, ok.stderr);
    const d = m.ler(m.orq('divisoes', 'principal-a-docs.json'));
    assert.deepEqual(validarDivisao(d), []);
    assert.equal(d.de, 'principal-a');
    assert.deepEqual(d.frentes, ['espera']);
    assert.equal(d.brief, fs.realpathSync(brief));
    assert.deepEqual(d.repos, ['fcoluiz/orquestrador']);
    assert.ok(d.prompt.startsWith('/orquestrador\n\n# Lote docs'));
    const nomes = m.ler(m.orq('lotes', 'principal-a.json')).frentes.map((x) => x.nome);
    assert.deepEqual(nomes, ['viva']);

    assert.equal(m.run('dividir', '--assunto=Docs X', '--titulo=x', '--frentes=a', `--brief=${brief}`).status, 1);
    assert.equal(m.run('dividir', '--assunto=x', '--titulo=x', '--frentes=a', '--brief=nao-existe.md').status, 1);
    assert.equal(m.run('dividir', '--assunto=x', '--titulo=x', '--frentes=', `--brief=${brief}`).status, 1);
  } finally {
    m.fim();
  }
});

test('dividir: sem registro de principal é recusado', () => {
  const m = maquina('sem-registro');
  try {
    const r = m.run('dividir', '--assunto=x', '--titulo=x', '--frentes=a', '--brief=b.md');
    assert.equal(r.status, 1);
  } finally {
    m.fim();
  }
});

test('dividir: --brief só .md dentro da pasta do estado do lote', () => {
  const m = maquina();
  try {
    const notas = path.join(m.config, 'notas');
    fs.mkdirSync(notas);
    assert.equal(m.run('gravar', `--estado=${path.join(notas, 'estado.md')}`).status, 0);
    assert.equal(m.run('frente', '--nome=espera', '--estado=fila').status, 0);
    const vizinho = path.join(m.config, 'fora.md');
    fs.writeFileSync(vizinho, '# fora\n');
    fs.writeFileSync(path.join(notas, 'brief.txt'), 'texto\n');
    for (const b of [vizinho, path.join(notas, '..', 'fora.md'), path.join(notas, 'brief.txt')]) {
      const r = m.run('dividir', '--assunto=x', '--titulo=x', '--frentes=espera', `--brief=${b}`);
      assert.equal(r.status, 1, b);
      assert.match(r.stderr, /pasta do estado/, b);
    }
    assert.equal(fs.existsSync(m.orq('divisoes')), false);
  } finally {
    m.fim();
  }
});

test('dividir: --brief por symlink que sai da pasta do lote é recusado', (t) => {
  const m = maquina();
  try {
    const notas = path.join(m.config, 'notas');
    fs.mkdirSync(notas);
    assert.equal(m.run('gravar', `--estado=${path.join(notas, 'estado.md')}`).status, 0);
    assert.equal(m.run('frente', '--nome=espera', '--estado=fila').status, 0);
    const fora = path.join(m.config, 'fora');
    fs.mkdirSync(fora);
    fs.writeFileSync(path.join(fora, 'segredo.md'), '# fora\n');
    let link = path.join(notas, 'brief.md');
    try {
      fs.symlinkSync(path.join(fora, 'segredo.md'), link, 'file');
    } catch {
      // Windows sem privilégio de symlink: uma junction de pasta (não pede admin) sai do mesmo jeito.
      try {
        fs.symlinkSync(fora, path.join(notas, 'sub'), 'junction');
        link = path.join(notas, 'sub', 'segredo.md');
      } catch {
        t.skip('o sistema não deixa criar symlink');
        return;
      }
    }
    const r = m.run('dividir', '--assunto=x', '--titulo=x', '--frentes=espera', `--brief=${link}`);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /pasta do estado/);
    assert.equal(fs.existsSync(m.orq('divisoes')), false);
  } finally {
    m.fim();
  }
});

test('dividir: registro vencido (mais de 7 dias) é recusado', () => {
  const m = maquina();
  try {
    const notas = path.join(m.config, 'notas');
    fs.mkdirSync(notas);
    assert.equal(m.run('gravar', `--estado=${path.join(notas, 'estado.md')}`).status, 0);
    assert.equal(m.run('frente', '--nome=espera', '--estado=fila').status, 0);
    const brief = path.join(notas, 'b.md');
    fs.writeFileSync(brief, '# b\n');
    const reg = m.orq('sessoes', 'principal-a.json');
    fs.writeFileSync(reg, JSON.stringify({ ...m.ler(reg), at: Date.now() - 8 * 86400000 }));
    const r = m.run('dividir', '--assunto=x', '--titulo=x', '--frentes=espera', `--brief=${brief}`);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /gravar/);
  } finally {
    m.fim();
  }
});

test('comum: a marca cai quando a skill é chamada de novo (registro --desde posterior)', () => {
  const m = maquina();
  try {
    assert.equal(m.run('comum').status, 0);
    const antes = Date.now() - 60000;
    assert.equal(m.run('registro', '--session=principal-a', `--desde=${antes}`).stdout, '');
    assert.ok(fs.existsSync(m.orq('comuns', 'principal-a.json')));
    const depois = Date.now() + 1000;
    assert.match(m.run('registro', '--session=principal-a', `--desde=${depois}`).stdout, /gravar/);
    assert.equal(fs.existsSync(m.orq('comuns', 'principal-a.json')), false);
  } finally {
    m.fim();
  }
});
