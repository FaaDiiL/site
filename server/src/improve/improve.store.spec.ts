import { mkdtemp, readFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ImproveStore } from './improve.store'

describe('ImproveStore (filskapande vid start)', () => {
  let dir: string

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'improve-store-'))
  })

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true })
  })

  const makeStore = () => {
    process.env.IMPROVE_DATA_DIR = dir
    return new ImproveStore()
  }

  it('skapar tomma filer vid första start', async () => {
    const store = makeStore()
    await store.onModuleInit()
    expect(await readFile(join(dir, 'suggestions.json'), 'utf8')).toBe('[]')
    expect(await readFile(join(dir, 'merge.log'), 'utf8')).toBe('')
  })

  it('appendar inte "[]" till en befintlig fil vid omstart', async () => {
    const store = makeStore()
    await store.onModuleInit()
    const suggestions = [
      {
        id: 'a',
        category: 'lesson',
        line: 'Kör type-check före commit',
        signature: 'check commit type-check',
        source: 'ai' as const,
        recurrenceCount: 1,
        firstSeenAt: new Date().toISOString(),
        lastSeenAt: new Date().toISOString(),
        status: 'open' as const,
        rejectedAt: null,
      },
    ]
    await store.save(suggestions)
    await store.appendLog('merged a: återkom 1 ggr')

    // Omstart: filerna får inte korrumperas av append.
    await makeStore().onModuleInit()
    expect(await readFile(join(dir, 'suggestions.json'), 'utf8')).toBe(
      JSON.stringify(suggestions, null, 2),
    )
    expect(await readFile(join(dir, 'merge.log'), 'utf8')).toBe(
      'merged a: återkom 1 ggr\n',
    )
    // Och filen måste fortfarande kunna läsas och parsas.
    const loaded = await store.load()
    expect(loaded).toHaveLength(1)
    expect(loaded[0].line).toBe('Kör type-check före commit')
  })
})