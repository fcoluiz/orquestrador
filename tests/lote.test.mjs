// Trava o contrato `orquestrador/lote@1` e a linha `ok-merge` (docs/lote-v1.md).
// Rodar: node --test tests/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { LOTE_SCHEMA, OK_MERGE, lerOksMerge, validarLote } from '../skills/orquestrador/scripts/metricas.mjs';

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
