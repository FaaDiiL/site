import { ImproveService } from './improve.service'
import { ImproveStore } from './improve.store'
import { NotFoundException } from '@nestjs/common'
import type { ImproveSuggestion } from './improve.types'

const DAY = 24 * 60 * 60 * 1000

describe('ImproveService (avduplicering av self-review-förslag)', () => {
  let store: jest.Mocked<Pick<ImproveStore, 'load' | 'save' | 'appendLog' | 'newId'>>
  let service: ImproveService
  let data: ImproveSuggestion[]

  const makeSuggestion = (
    overrides: Partial<ImproveSuggestion> = {},
  ): ImproveSuggestion => ({
    id: 'existing-1',
    category: 'lesson',
    line: 'Kör type-check före commit',
    signature: service.signatureOf('Kör type-check före commit'),
    source: 'ai',
    recurrenceCount: 1,
    firstSeenAt: new Date(Date.now() - 10 * DAY).toISOString(),
    lastSeenAt: new Date(Date.now() - 10 * DAY).toISOString(),
    status: 'open',
    rejectedAt: null,
    ...overrides,
  })

  beforeEach(() => {
    data = []
    store = {
      load: jest.fn(async () => structuredClone(data)),
      save: jest.fn(async (s: ImproveSuggestion[]) => {
        data = structuredClone(s)
      }),
      appendLog: jest.fn(async () => undefined),
      newId: jest.fn(() => 'new-id-1'),
    }
    service = new ImproveService(store as unknown as ImproveStore)
  })

  it('släpper igenom ett unikt förslag', async () => {
    const results = await service.submit([
      { category: 'lesson', text: 'Lås GitHub Actions på commit-hash' },
    ])
    expect(results).toHaveLength(1)
    expect(results[0].action).toBe('shown')
    expect(results[0].suggestion.source).toBe('ai')
    expect(data).toHaveLength(1)
  })

  it('detekterar en dubblett och uppdaterar räknare och datum istället', async () => {
    data.push(makeSuggestion())
    const results = await service.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(results[0].action).toBe('merged')
    expect(results[0].suggestion.recurrenceCount).toBe(2)
    expect(results[0].suggestion.source).toBe('ai')
    // Originaltexten ska aldrig skrivas över.
    expect(results[0].suggestion.line).toBe('Kör type-check före commit')
    expect(data).toHaveLength(1)
    expect(store.appendLog).toHaveBeenCalledWith(
      expect.stringContaining('merged existing-1'),
    )
  })

  it('detekterar dubblett med olika formulerad men lik text', async () => {
    data.push(makeSuggestion())
    const results = await service.submit([
      { category: 'lesson', text: 'Kör type-check före varje commit' },
    ])
    expect(results[0].action).toBe('merged')
  })

  it('slår inte samman olika förslag som råkar dela nyckelord', async () => {
    data.push(makeSuggestion())
    const results = await service.submit([
      {
        category: 'lesson',
        text: 'Commit ofta men kör inte type-check i webhook-deploy',
      },
    ])
    expect(results[0].action).toBe('shown')
    expect(data).toHaveLength(2)
  })

  it('döljer ny dubblett mot nyligen avvisat förslag och loggar varför', async () => {
    data.push(
      makeSuggestion({
        status: 'rejected',
        rejectedAt: new Date(Date.now() - 5 * DAY).toISOString(),
      }),
    )
    const results = await service.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(results[0].action).toBe('hidden')
    expect(store.appendLog).toHaveBeenCalledWith(
      expect.stringContaining('hidden existing-1'),
    )
    expect(data).toHaveLength(1)
  })

  it('dry run-loggar dubblett utan att dölja något', async () => {
    const dryService = new ImproveService(store as unknown as ImproveStore)
    Object.defineProperty(dryService, 'dryRun', { value: true })
    data.push(makeSuggestion())
    const results = await dryService.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(results).toEqual([])
    expect(store.appendLog).toHaveBeenCalledWith(
      expect.stringContaining('would-merge existing-1'),
    )
    // Ingen förändring i datan: originaltext och räknare orörda.
    expect(data[0].recurrenceCount).toBe(1)
  })

  it('kör self-review-flödet två gånger med samma material: förslaget visas bara en gång', async () => {
    // Första körningen: förslaget visas.
    const first = await service.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(first[0].action).toBe('shown')
    // Andra körningen med samma material: detsamma förslag, räknaren ökar.
    const second = await service.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(second[0].action).toBe('merged')
    expect(second[0].suggestion.recurrenceCount).toBe(2)
    expect(data).toHaveLength(1)
    // Synlig lista innehåller fortfarande bara ett förslag, AI-märkt.
    const visible = await service.listVisible()
    expect(visible).toHaveLength(1)
    expect(visible[0].source).toBe('ai')
  })

  it('blockerar dubblett exakt vid dag 30 efter avvisande', async () => {
    data.push(
      makeSuggestion({
        status: 'rejected',
        rejectedAt: new Date(Date.now() - 30 * DAY + 60 * 1000).toISOString(),
      }),
    )
    const results = await service.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(results[0].action).toBe('hidden')
  })

  it('släpper igenom ny liknande text exakt vid dag 31 efter avvisande', async () => {
    data.push(
      makeSuggestion({
        status: 'rejected',
        rejectedAt: new Date(Date.now() - 31 * DAY - 60 * 1000).toISOString(),
      }),
    )
    const results = await service.submit([
      { category: 'lesson', text: 'Kör type-check före commit' },
    ])
    expect(results[0].action).toBe('shown')
    expect(data).toHaveLength(2)
  })

  it('deduplicerar inte över kategorier', async () => {
    data.push(makeSuggestion())
    const results = await service.submit([
      { category: 'idea', text: 'Kör type-check före commit' },
    ])
    expect(results[0].action).toBe('shown')
  })

  it('gallrar e-post, telefonnummer och långa talsträngar från texten', () => {
    const line = service.sanitize(
      'Mail fadil@example.com eller ring +46 70 123 456 78, build 123456789012',
    )
    expect(line).toContain('[e-post]')
    expect(line).toContain('[telefon]')
    expect(line).toContain('[tal]')
    expect(line).not.toContain('example.com')
    expect(line.length).toBeLessThanOrEqual(200)
  })

  it('begränsar antalet lagrade poster och loggar trimmade förslag', async () => {
    const capped = new ImproveService(store as unknown as ImproveStore)
    Object.defineProperty(capped, 'maxSuggestions', { value: 2 })
    data.push(
      makeSuggestion({
        id: 'old-1',
        lastSeenAt: new Date(Date.now() - 5 * DAY).toISOString(),
      }),
      makeSuggestion({
        id: 'old-2',
        lastSeenAt: new Date(Date.now() - 2 * DAY).toISOString(),
      }),
    )
    const results = await capped.submit([
      { category: 'lesson', text: 'Lås GitHub Actions på commit-hash' },
    ])
    expect(results[0].action).toBe('shown')
    // Äldsta posten gallras bort: lagrat antal hålls vid gränsen.
    expect(data).toHaveLength(2)
    expect(data.map((s) => s.id)).toEqual(['old-2', 'new-id-1'])
    expect(store.appendLog).toHaveBeenCalledWith(
      expect.stringContaining('trimmed old-1'),
    )
  })

  it('kastar NotFoundException vid reject på okänt id (404, inte 500)', async () => {
    await expect(service.reject('finns-inte')).rejects.toBeInstanceOf(
      NotFoundException,
    )
  })

  it('listVisible döljer avvisade oavsett ålder', async () => {
    data.push(
      makeSuggestion({
        id: 'a',
        status: 'rejected',
        rejectedAt: new Date(Date.now() - 5 * DAY).toISOString(),
      }),
      makeSuggestion({
        id: 'b',
        status: 'rejected',
        rejectedAt: new Date(Date.now() - 40 * DAY).toISOString(),
      }),
    )
    const visible = await service.listVisible()
    expect(visible).toEqual([])
  })
})