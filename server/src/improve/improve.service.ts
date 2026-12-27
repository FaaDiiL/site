import { Injectable, NotFoundException } from '@nestjs/common'
import { ImproveStore } from './improve.store'
import type {
  ImproveSuggestion,
  ImproveSuggestionInput,
  ImproveSubmitResult,
} from './improve.types'

/**
 * Avduplicering av self-review-förslag.
 *
 * Minsta möjliga lösning utan extern AI-tjänst: varje förslag reduceras till
 * en gallrad rad och en nyckelordssignatur (tokenmängd). Ett nytt förslag är
 * en dubblett om likheten (Jaccard) mellan två signaturer i samma kategori är
 * >= IMPROVE_SIMILARITY_THRESHOLD (konfigurerbar tröskel).
 *
 * Avvisande är tidsbegränsat: ett förslag avvisat för mer än
 * IMPROVE_REJECT_BLOCK_DAYS (30) dagar sedan blockerar inte nya liknande
 * förslag.
 *
 * Vid sammanslagning skrivs aldrig originaltexten om: bara
 * recurrenceCount/lastSeenAt uppdateras och en rad läggs i merge.log.
 */
@Injectable()
export class ImproveService {
  private readonly similarityThreshold = Number(
    process.env.IMPROVE_SIMILARITY_THRESHOLD ?? '0.6',
  )
  private readonly rejectBlockDays = Number(
    process.env.IMPROVE_REJECT_BLOCK_DAYS ?? '30',
  )
  /**
   * Tyst läge: dubbletter loggas ("skulle ha dolt/slagit ihop X") men döljs
   * inte. Kör mot verkligt material en tid innan sätts till false.
   */
  private readonly dryRun = process.env.IMPROVE_DRY_RUN === 'true'
  /**
   * Övre gräns för lagrade poster: POST /api/improve är öppet, så filen
   * annars kan växa obegränsat (gallring per ålder tar inte bort nyckliga
   * poster). Äldsta förslag trimmas bort när gränsen överskrids.
   */
  private readonly maxSuggestions = Number(
    process.env.IMPROVE_MAX_SUGGESTIONS ?? '500',
  )

  constructor(private readonly store: ImproveStore) {}

  /**
   * Gallrar känd persondata (e-post, telefonnummer, långa talsträngar) och
   * returnerar en kort rad. Aldrig hela konversationsutdraget.
   */
  sanitize(text: string): string {
    return text
      .replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, '[e-post]')
      // Tal före telefon: annars slukar telefonmönstret hela talsträngen.
      .replace(/\b\d{9,}\b/g, '[tal]')
      .replace(/\b(?:\+?\d[\s-]?){7,}\d\b/g, '[telefon]')
      .replace(/\s+/g, ' ')
      .trim()
      .slice(0, 200)
  }

  /** Nyckelordssignatur: sorterad, distinkt tokenmängd från en rad. */
  signatureOf(line: string): string {
    const tokens = new Set(
      line
        .toLowerCase()
        .split(/[^a-z0-9åäöé]+/)
        .filter((t) => t.length >= 4),
    )
    return [...tokens].sort().join(' ')
  }

  /** Jaccard-likhet mellan två nyckelordssignaturer (0–1). */
  similarity(a: string, b: string): number {
    const setA = new Set(a ? a.split(' ') : [])
    const setB = new Set(b ? b.split(' ') : [])
    if (setA.size === 0 || setB.size === 0) return 0
    let shared = 0
    for (const t of setA) if (setB.has(t)) shared++
    return shared / (setA.size + setB.size - shared)
  }

  /**
   * Returnerar förslagen som ska visas ägaren: bara oavgjorda. Avvisade
   * förslag döljs tills en ny liknande text släpps in som eget förslag
   * (30-dagarsregeln i submit).
   */
  async listVisible(): Promise<ImproveSuggestion[]> {
    const all = await this.store.load()
    return all.filter((s) => s.status === 'open')
  }

  /**
   * Kör self-review-flödet: ta emot förslag, deduplicera mot befintliga
   * (oavgjorda) förslag i samma kategori och spara resultatet.
   */
  async submit(inputs: ImproveSuggestionInput[]): Promise<ImproveSubmitResult[]> {
    const existing = await this.store.load()
    const results: ImproveSubmitResult[] = []

    for (const input of inputs) {
      const line = this.sanitize(input.text)
      const signature = this.signatureOf(line)
      const now = new Date().toISOString()

      const duplicate = existing.find(
        (s) =>
          s.category === input.category &&
          // Avvisade förslag blockerar bara i rejectBlockDays dagar; efter
          // det släpps en ny liknande text in som ett eget förslag.
          (s.status === 'open' ||
            (s.rejectedAt !== null &&
              Date.now() - new Date(s.rejectedAt).getTime() <=
                this.rejectBlockDays * 24 * 60 * 60 * 1000)) &&
          this.similarity(signature, s.signature) >= this.similarityThreshold,
      )

      if (duplicate) {
        if (this.dryRun) {
          // Tyst läge: logga bara vad som skulle ha hänt, rör ingen data.
          const logLine = `${now} ${
            duplicate.status === 'rejected' ? 'would-hide' : 'would-merge'
          } ${duplicate.id} (${input.category}): likt befintligt förslag "${duplicate.line}"`
          await this.store.appendLog(logLine)
          continue
        }
        if (duplicate.status === 'rejected') {
          // Nyligen avvisat dubblett: dölj men logga varför.
          const logLine = `${now} hidden ${duplicate.id} (${input.category}): likt nyligen avvisat förslag "${duplicate.line}"`
          results.push({ action: 'hidden', suggestion: duplicate })
          await this.store.appendLog(logLine)
          continue
        }
        // Sammanslagning: rör aldrig originaltexten, bara räknare/datum.
        duplicate.recurrenceCount += 1
        duplicate.lastSeenAt = now
        const logLine = `${now} merged ${duplicate.id} (${input.category}): "${duplicate.line}" (återkom ${duplicate.recurrenceCount} ggr)`
        results.push({ action: 'merged', suggestion: duplicate })
        await this.store.appendLog(logLine)
        continue
      }

      const suggestion: ImproveSuggestion = {
        id: this.store.newId(),
        category: input.category,
        line,
        signature,
        source: 'ai',
        recurrenceCount: 1,
        firstSeenAt: now,
        lastSeenAt: now,
        status: 'open',
        rejectedAt: null,
      }
      existing.push(suggestion)
      results.push({ action: 'shown', suggestion })
    }

    // Begränsa det lagrade antalet: släpp innytt förslag men håll filen
    // ändlig genom att gallra bort äldsta (minsta lastSeenAt) poster.
    if (existing.length > this.maxSuggestions) {
      const overflow = existing.length - this.maxSuggestions
      const removed = [...existing]
        .sort((a, b) => a.lastSeenAt.localeCompare(b.lastSeenAt))
        .slice(0, overflow)
        .map((s) => s.id)
      const kept = existing.filter((s) => !removed.includes(s.id))
      for (const id of removed) {
        await this.store.appendLog(
          `${now} trimmed ${id}: för många lagrade förslag (max ${this.maxSuggestions})`,
        )
      }
      existing.length = 0
      existing.push(...kept)
    }

    await this.store.save(existing)
    return results
  }

  /** Avvisa ett förslag; tidpunkten lagras för 30-dagarsregeln. */
  async reject(id: string): Promise<ImproveSuggestion> {
    const all = await this.store.load()
    const found = all.find((s) => s.id === id)
    if (!found) throw new NotFoundException(`Suggestion ${id} not found`)
    found.status = 'rejected'
    found.rejectedAt = new Date().toISOString()
    await this.store.save(all)
    return found
  }

  /** Merge-loggrader (senaste raderna) för spårbarhet. */
  async readLog(): Promise<string[]> {
    return this.store.readLog()
  }
}