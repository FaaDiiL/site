import { Injectable, OnModuleInit } from '@nestjs/common'
import { randomUUID } from 'node:crypto'
import { access, mkdir, readFile, writeFile, appendFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { ImproveSuggestion } from './improve.types'

/**
 * Lagring av self-review-förslag i en JSON-fil i appens datamapp.
 *
 * Filen och loggraden ligger i en mapp som .gitignore täcker, så de hamnar
 * aldrig i versionshistoriken. Rättigheterna sätts till 0o600/0o700 (ägarens
 * process) med samma nivå som övriga lokala datafiler.
 *
 * Livslängd: poster och loggrader gallras vid varje inläsning (se
 * IMPROVE_RETENTION_DAYS och IMPROVE_LOG_MAX_LINES) så filerna inte växer
 * obegränsat.
 */
@Injectable()
export class ImproveStore implements OnModuleInit {
  private readonly dataDir =
    process.env.IMPROVE_DATA_DIR ?? join(process.cwd(), '.improve')
  private readonly dataFile = join(this.dataDir, 'suggestions.json')
  private readonly logFile = join(this.dataDir, 'merge.log')
  private readonly retentionDays = Number(
    process.env.IMPROVE_RETENTION_DAYS ?? '180',
  )
  private readonly logMaxLines = Number(
    process.env.IMPROVE_LOG_MAX_LINES ?? '200',
  )

  async onModuleInit(): Promise<void> {
    await mkdir(this.dataDir, { recursive: true, mode: 0o700 })
    await this.ensureFile(this.dataFile, '[]')
    await this.ensureFile(this.logFile, '')
  }

  /** Skapa filen endast om den saknas; appendar aldrig till befintlig fil. */
  private async ensureFile(file: string, content: string): Promise<void> {
    try {
      await access(file)
    } catch {
      await writeFile(file, content, { flag: 'wx', mode: 0o600 })
    }
  }

  async load(): Promise<ImproveSuggestion[]> {
    const raw = await readFile(this.dataFile, 'utf8')
    const all = JSON.parse(raw) as ImproveSuggestion[]
    const cutoff = Date.now() - this.retentionDays * 24 * 60 * 60 * 1000
    const kept = all.filter(
      (s) => new Date(s.lastSeenAt).getTime() >= cutoff,
    )
    if (kept.length !== all.length) await this.save(kept)
    return kept
  }

  async save(suggestions: ImproveSuggestion[]): Promise<void> {
    await writeFile(this.dataFile, JSON.stringify(suggestions, null, 2), {
      mode: 0o600,
    })
  }

  async appendLog(line: string): Promise<void> {
    await appendFile(this.logFile, line + '\n', 'utf8')
    // Rotera loggraden så den inte växer obegränsat.
    const raw = await readFile(this.logFile, 'utf8')
    const lines = raw.split('\n').filter(Boolean)
    if (lines.length > this.logMaxLines) {
      await writeFile(
        this.logFile,
        lines.slice(-this.logMaxLines).join('\n') + '\n',
        'utf8',
      )
    }
  }

  newId(): string {
    return randomUUID()
  }

  async readLog(): Promise<string[]> {
    const raw = await readFile(this.logFile, 'utf8')
    return raw.split('\n').filter(Boolean)
  }
}