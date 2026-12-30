import { test, beforeEach, afterEach } from 'node:test'
import assert from 'node:assert/strict'
import { summarize } from '../server/ai.js'

const result = {
  rows: Array.from({ length: 32 }, (_, i) => ({ label: 'City ' + i, value: i })),
  plan: { aggregate: 'sum', group: 'city', metric: 'sales' },
  insight: 'The highest value is 31.',
  usage: { input: 1, output: 2, cost: null },
  engine: 'groq',
}
const question = 'Total sales by city'
const original = globalThis.fetch
const env = { ...process.env }
const run = (mode = 'groq') => summarize(mode, question, { ...result, engine: mode })
const groq = (content) =>
  Response.json({
    choices: [{ message: { content } }],
    usage: { prompt_tokens: 5, completion_tokens: 4 },
  })
beforeEach(() => {
  delete process.env.GROQ_MODEL
  delete process.env.GEMINI_MODEL
  process.env.GROQ_API_KEY = 'key-not-for-display'
  process.env.GEMINI_API_KEY = 'key-not-for-display'
})
afterEach(() => {
  for (const k of ['GROQ_API_KEY', 'GEMINI_API_KEY', 'GROQ_MODEL', 'GEMINI_MODEL']) {
    if (k in env) process.env[k] = env[k]
    else delete process.env[k]
  }
  globalThis.fetch = original
})

test('Groq summary uses strict structured output, limits rows and retries malformed JSON once', async () => {
  const requests = []
  globalThis.fetch = async (_, req) => {
    requests.push(JSON.parse(req.body))
    return groq(
      requests.length === 1
        ? '{"summary":'
        : '{"summary":"Cities vary.","followUp":"Average by city?"}'
    )
  }
  const r = await run()
  assert.equal(requests.length, 2)
  assert.equal(requests[0].model, 'openai/gpt-oss-120b')
  assert.equal(requests[0].response_format.json_schema.strict, true)
  assert.equal(JSON.parse(requests[0].messages[1].content).rows.length, 25)
  assert.equal(r.aiReport.summary, 'Cities vary.')
  assert.equal(r.warning, undefined)
  assert.equal(r.usage.input, 11)
  assert.equal(r.usage.output, 10)
  assert.deepEqual(r.rows, result.rows)
})
test('custom JSON model keeps a useful fenced summary even without a follow-up', async () => {
  process.env.GROQ_MODEL = 'custom-model'
  let request
  globalThis.fetch = async (_, req) => {
    request = JSON.parse(req.body)
    return groq('\x60\x60\x60json\n{"summary":"One city leads."}\n\x60\x60\x60')
  }
  const r = await run()
  assert.equal(request.model, 'custom-model')
  assert.equal(request.response_format.type, 'json_object')
  assert.equal(r.aiReport.summary, 'One city leads.')
  assert.equal(r.aiReport.followUp, '')
})
test('Gemini joins text parts, excludes thoughts and handles invalid API key errors', async () => {
  let request
  globalThis.fetch = async (_, req) => {
    request = JSON.parse(req.body)
    return Response.json({
      candidates: [
        {
          content: {
            parts: [
              { text: 'internal', thought: true },
              { text: '{"summary":' },
              { text: '"Two groups."}' },
            ],
          },
        },
      ],
    })
  }
  const r = await run('gemini')
  assert.equal(request.generationConfig.temperature, undefined)
  assert.equal(r.aiReport.summary, 'Two groups.')
  globalThis.fetch = async () =>
    Response.json({ error: { message: 'API key not valid. key-not-for-display' } }, { status: 400 })
  const e = await run('gemini')
  assert.match(e.warning, /Gemini .*GEMINI_API_KEY/)
  assert.doesNotMatch(e.warning, /key-not-for-display/)
})
for (const [status, code, expect] of [
  [400, 'model_decommissioned', /GROQ_MODEL=openai\/gpt-oss-120b/],
  [401, 'invalid_api_key', /GROQ_API_KEY/],
  [403, 'denied', /Access denied/],
  [429, 'rate_limit_exceeded', /Wait 15 seconds/],
  [413, 'too_large', /smaller result set/],
]) {
  test(
    'HTTP ' + status + ' gives a safe, actionable warning without automatic retries',
    async () => {
      process.env.GROQ_MODEL = 'llama-3.3-70b-versatile'
      let calls = 0
      globalThis.fetch = async () => {
        calls++
        return Response.json(
          { error: { code, message: 'private payload key-not-for-display' } },
          { status, headers: { 'Retry-After': '15' } }
        )
      }
      const r = await run()
      assert.equal(calls, 1)
      assert.equal(r.insight, result.insight)
      assert.equal(r.aiReport, undefined)
      assert.match(r.warning, expect)
      assert.ok(r.warning.includes('HTTP ' + status))
      assert.doesNotMatch(JSON.stringify(r), /private payload|key-not-for-display/)
    }
  )
}
test('blank reports cannot silently suppress the warning, and timeout details stay private', async () => {
  let calls = 0
  globalThis.fetch = async () => {
    calls++
    return groq('{"summary":"  "}')
  }
  assert.match((await run()).warning, /incomplete or invalid/)
  assert.equal(calls, 2)
  globalThis.fetch = async () => {
    throw new DOMException('private details', 'TimeoutError')
  }
  const r = await run()
  assert.match(r.warning, /timed out/)
  assert.doesNotMatch(r.warning, /private details/)
})
test('one temporary upstream outage recovers and reports only the successful output', async () => {
  let calls = 0
  globalThis.fetch = async () =>
    ++calls === 1
      ? new Response('temporarily down', { status: 503 })
      : groq('{"summary":"Sales differ."}')
  const r = await run()
  assert.equal(calls, 2)
  assert.equal(r.aiReport.summary, 'Sales differ.')
  assert.equal(r.warning, undefined)
})
