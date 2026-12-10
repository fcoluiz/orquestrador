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
    assert.equal(m.run('gravar', '--estado=E', '--repos=fcoluiz/orquestrador').status, 0);
    assert.equal(m.run('frente', '--nome=viva', '--estado=ativa').status, 0);
    assert.equal(m.run('frente', '--nome=espera', '--estado=fila').status, 0);
    const brief = path.join(m.config, 'divisao-docs.md');
    fs.writeFileSync(brief, '# Lote docs\n\nPedido do dono: "separar a documentação".\n');

    const viva = m.run('dividir', '--assunto=docs', '--titulo=Docs', '--frentes=viva', `--brief=${brief}`);
    assert.equal(viva.status, 1);
    assert.match(viva.stderr, /viva/);

    const ok = m.run('dividir', '--assunto=docs', '--titulo=Documentação', '--frentes=espera,nova', `--brief=${brief}`);
    assert.equal(ok.status, 0, ok.stderr);
    const d = m.ler(m.orq('divisoes', 'principal-a-docs.json'));
    assert.deepEqual(validarDivisao(d), []);
    assert.equal(d.de, 'principal-a');
    assert.deepEqual(d.frentes, ['espera', 'nova']);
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
