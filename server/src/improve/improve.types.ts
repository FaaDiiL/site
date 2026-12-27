/**
 * Typer för Jarvis självförbättring (self-reviewer).
 *
 * Rättslig grund (GDPR art. 6.1 f): ägarens berättigade intresse av att
 * förbättra sitt eget verktyg. Därför får förslag och metadata lämnas i
 * appens lokala datamapp, aldrig i publicerad kod.
 */

/** Indata från self-reviewern: en kategori (t.ex. "lesson") och text. */
export interface ImproveSuggestionInput {
  category: string
  text: string
}

/**
 * Ett sparat förslag. Lagras medvetet litet: ingen konversationshistorik,
 * bara en gallrad kort rad och en nyckelordssignatur.
 */
export interface ImproveSuggestion {
  id: string
  category: string
  /** Kort, gallrad rad (e-post/telefon/långa talsträngar bortraderade). */
  line: string
  /** Nyckelordssignatur som används för likhetsjämförelse. */
  signature: string
  /**
   * AI-märkning (art. 50): texten är genererad av self-reviewer-AI:n,
   * inte en anteckning från ägaren. Följer med även efter sammanslagning.
   */
  source: 'ai'
  recurrenceCount: number
  firstSeenAt: string
  lastSeenAt: string
  status: 'open' | 'rejected'
  /** Tidsstämpel för senaste avvisande, null om förslaget inte avvisats. */
  rejectedAt: string | null
}

export type ImproveSubmitResult = {
  /**
   * shown  – förslaget visas ägaren
   * merged – dubblett mot befintligt förslag, uppdaterat med återkomster
   * hidden – dolt bakom ett nyligen avvisat förslag
   */
  action: 'shown' | 'merged' | 'hidden'
  suggestion: ImproveSuggestion
}