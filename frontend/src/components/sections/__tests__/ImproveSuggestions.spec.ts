import { mount } from '@vue/test-utils'
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest'
import { createI18n } from 'vue-i18n'

import ImproveSuggestions from '../ImproveSuggestions.vue'
import sv from '../../../i18n/locales/sv'
import en from '../../../i18n/locales/en'

const i18n = createI18n({
  legacy: false,
  locale: 'sv',
  fallbackLocale: 'en',
  messages: { sv, en },
})

describe('ImproveSuggestions', () => {
  beforeEach(() => {
    vi.stubGlobal('fetch', vi.fn())
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('märker varje förslag som AI-gjord, även efter sammanslagning', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({
        source: 'ai',
        suggestions: [
          {
            id: 's1',
            category: 'lesson',
            line: 'Kör type-check före commit',
            source: 'ai',
            recurrenceCount: 3,
            lastSeenAt: '2026-02-01T10:00:00.000Z',
          },
        ],
      }),
    } as Response)

    const wrapper = mount(ImproveSuggestions, { global: { plugins: [i18n] } })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Kör type-check'))

    // Tydlig AI-etikett per förslag.
    expect(wrapper.text()).toContain('Genererad av self-reviewer-AI')
    // Återkomster visas fortfarande med AI-märkning.
    expect(wrapper.text()).toContain('3')
  })

  it('viser tomt läge när listan är tom', async () => {
    vi.mocked(fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ source: 'ai', suggestions: [] }),
    } as Response)

    const wrapper = mount(ImproveSuggestions, { global: { plugins: [i18n] } })
    await vi.waitFor(() => expect(wrapper.text()).toContain('Inga förslag just nu.'))
  })

  it('visar felmeddelande när API:t inte svarar', async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response)

    const wrapper = mount(ImproveSuggestions, { global: { plugins: [i18n] } })
    await vi.waitFor(() =>
      expect(wrapper.text()).toContain('Kunde inte ladda förslagen.'),
    )
  })
})