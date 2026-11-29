// Aviso de registro esquecido: a skill chamada e a sessão sem `metricas.mjs gravar`.
// O script é simulado em `process.run`: `faixa` devolve o JSON de uma principal registrada (ou
// nada), `registro` devolve o aviso.
import { describe, expect, test, type Engine } from 'claude-code/testing'
import type { On } from 'claude-code'

const AVISO = '[orquestrador] A skill foi chamada nesta sessão, mas a principal não está registrada'
const FAIXA = JSON.stringify({ text: 'faixa', compactarEm: 200 })

function mundo(on: On, registrada: boolean) {
  const contexto: string[][] = []
  on('session.id', () => ({ value: 'sessao-teste' }))
  on('session.usage', () => ({ value: { startedAt: 0, context: { tokens: 1000 }, rateLimits: [] } }) as never)
  on('process.run', ($, e) => {
    const cmd = e.argv[2]
    const stdout = cmd === 'faixa' ? (registrada ? FAIXA : '') : cmd === 'registro' && !registrada ? AVISO : ''
    return { value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false } }
  })
  on('skill.prompt', ($, e) => ({ text: e.text }))
  on('turn.complete', () => ({ text: '' }))
  on('prompt.submit', ($, e) => {
    contexto.push([...(e.context ?? [])])
    return { text: e.text }
  })
  return contexto
}

let n = 0
async function turno($: Engine) {
  await $.turn.complete({ answer: 'ok', durationMs: 1, isAborted: false, turnId: `t${++n}` })
  await new Promise(r => setTimeout(r, 20)) // a faixa atualiza sem segurar o fim do turno
}

async function mensagem($: Engine, text = 'segue') {
  await $.prompt.submit({ text, wait: false, origin: { kind: 'composer' } as never })
}

const avisos = (c: string[][]) => c.flat().filter(x => x.startsWith(AVISO)).length

describe('registro esquecido da principal', () => {
  test('skill chamada e sem registro: avisa uma vez só, depois do segundo turno', async ($, on) => {
    const c = mundo(on, false)
    await $.skill.prompt({ skill: 'orquestrador:orquestrador', text: 'skill' })
    await turno($)
    await mensagem($)
    expect(avisos(c)).toBe(0)
    await turno($)
    await mensagem($)
    expect(avisos(c)).toBe(1)
    for (let i = 0; i < 3; i++) {
      await turno($)
      await mensagem($)
    }
    expect(avisos(c)).toBe(1)
  })

  test('sessão registrada: não avisa', async ($, on) => {
    const c = mundo(on, true)
    await $.skill.prompt({ skill: 'orquestrador:orquestrador', text: 'skill' })
    for (let i = 0; i < 4; i++) {
      await turno($)
      await mensagem($)
    }
    expect(avisos(c)).toBe(0)
  })

  test('sessão sem a skill: não avisa', async ($, on) => {
    const c = mundo(on, false)
    for (let i = 0; i < 4; i++) {
      await turno($)
      await mensagem($)
    }
    expect(avisos(c)).toBe(0)
  })
})
