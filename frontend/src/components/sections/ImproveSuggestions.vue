<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import GlassCard from '@/components/ui/GlassCard.vue'
import SectionWrapper from '@/components/ui/SectionWrapper.vue'

/** Svar från GET /api/improve (server/src/improve/improve.controller.ts). */
interface ImproveSuggestion {
  id: string
  category: string
  line: string
  source: 'ai'
  recurrenceCount: number
  lastSeenAt: string
}

const { t, d } = useI18n()

const API_URL = import.meta.env.VITE_API_URL ?? ''

const suggestions = ref<ImproveSuggestion[]>([])
const status = ref<'loading' | 'ready' | 'error'>('loading')

async function load() {
  try {
    const res = await fetch(`${API_URL}/api/improve`)
    if (!res.ok) throw new Error()
    const body = (await res.json()) as {
      source: 'ai'
      suggestions: ImproveSuggestion[]
    }
    suggestions.value = body.suggestions
    status.value = 'ready'
  } catch {
    status.value = 'error'
  }
}

onMounted(load)
</script>

<template>
  <SectionWrapper id="improve">
    <div class="reveal mb-4">
      <h2 class="font-heading text-4xl font-bold" style="font-family: var(--font-heading); color: var(--text)">
        {{ t('improve.title') }}
      </h2>
    </div>

    <p v-if="status === 'error'" class="text-sm" style="color: #ef4444" role="alert">
      {{ t('improve.error') }}
    </p>
    <p v-else-if="status === 'ready' && suggestions.length === 0" style="color: var(--text-muted)">
      {{ t('improve.empty') }}
    </p>

    <ul v-else class="flex flex-col gap-4 list-none p-0 m-0">
      <li v-for="s in suggestions" :key="s.id">
        <GlassCard>
          <p class="m-0" style="color: var(--text)">{{ s.line }}</p>
          <!-- Synlig AI-märkning (art. 50): texten är AI-gjord, även efter
               sammanslagning med återkomster. -->
          <p class="text-xs font-semibold tracking-widest uppercase mt-2 mb-0" style="color: var(--accent-mid)">
            {{ t('improve.ai_label') }}
          </p>
          <p v-if="s.recurrenceCount > 1" class="text-xs mt-1 mb-0" style="color: var(--text-muted)">
            {{ t('improve.recurrence', { count: s.recurrenceCount, date: d(new Date(s.lastSeenAt), 'short') }) }}
          </p>
        </GlassCard>
      </li>
    </ul>
  </SectionWrapper>
</template>