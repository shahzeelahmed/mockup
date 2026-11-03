<template>
  <article class="project-card" :aria-labelledby="`title-${project.id}`" :style="{ '--entry-delay': `${Math.min(index, 5) * 35}ms` }">
    <a class="cover-link" :href="previewUrl(project.current)" :aria-label="`Open ${project.title} preview`" @click.prevent="$emit('preview', project.current)">
      <Preview :round="project.current" :theme="theme" />
      <span class="cover-open"><span class="lucide-arrow-up-right size-4" />Open preview</span>
    </a>
    <div class="project-content">
      <div class="project-title-row">
        <h2 :id="`title-${project.id}`">{{ project.title }}</h2>
        <Popover align="end" :offset="6">
          <template #trigger="{ open }">
            <button class="history-toggle quiet-link" :aria-expanded="open">
              {{ project.history.length }} {{ project.history.length === 1 ? 'round' : 'rounds' }}<span class="lucide-chevron-down size-3" :class="{ rotated: open }" />
            </button>
          </template>
          <template #default="{ close }">
            <div class="round-menu">
              <p class="round-menu-title">Saved rounds</p>
              <div v-for="round in project.history" :key="round.slug" class="round-item">
                <button class="round-open" :disabled="!round.built" @click="close(); $emit('preview', round)">
                  <span class="round-name">Round {{ round.version }}<Badge v-if="round.slug === project.current.slug" theme="blue" size="sm" label="Current" /></span>
                  <span class="round-status"><span class="status-dot" :class="round.status" />{{ titleCase(round.status) }}</span>
                </button>
                <Button variant="ghost" size="sm" icon="lucide-file-text" :aria-label="`Round ${round.version} notes`" @click="close(); $emit('notes', round)" />
              </div>
            </div>
          </template>
        </Popover>
        <Dropdown :options="menu" align="end"><Button icon="lucide-ellipsis" variant="ghost" size="sm" :aria-label="`More options for ${project.title}`" /></Dropdown>
      </div>
      <p class="project-meta"><span>Round {{ project.current.version }}</span><span class="meta-divider">·</span><span class="status-dot" :class="project.current.status" />{{ titleCase(project.current.status) }}<span v-if="project.current.selectedVariant" class="selected-variant">{{ project.current.selectedVariant }}</span><Button v-if="project.history.filter(round => round.built).length > 1" class="compare-link" size="xs" label="Compare" icon-left="lucide-columns-2" @click="$emit('compare', project)" /></p>
      <p class="project-description">{{ project.description }}</p>
    </div>
  </article>
</template>
<script setup>
import { computed } from 'vue'
import { Badge, Button, Dropdown, Popover } from 'frappe-ui'
import Preview from './Preview.vue'
import { previewUrl, titleCase } from './data'
const props = defineProps({ project: { type: Object, required: true }, theme: { type: String, default: 'dark' }, index: { type: Number, default: 0 } })
const emit = defineEmits(['preview', 'compare', 'notes', 'command', 'delete'])
const menu = computed(() => [
  { label: 'Round notes', icon: 'lucide-file-text', onClick: () => emit('notes', props.project.current) },
  { label: 'Live preview command', icon: 'lucide-terminal', onClick: () => emit('command', props.project.current) },
  { label: 'Delete round', icon: 'lucide-trash-2', theme: 'red', onClick: () => emit('delete', props.project.current) },
])
</script>
