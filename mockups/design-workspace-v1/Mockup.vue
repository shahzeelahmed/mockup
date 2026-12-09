<template>
  <div class="design-workspace">
    <header class="workspace-header">
      <div class="workspace-heading"><h1><svg class="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect width="24" height="24" rx="6" fill="currentColor" /><rect x="9" y="5.5" width="9.5" height="9.5" rx="2.5" fill="var(--surface-base)" fill-opacity=".4" /><rect x="5.5" y="9" width="9.5" height="9.5" rx="2.5" fill="var(--surface-base)" /></svg>Design workspace</h1><Tabs v-model="collection"><TabList variant="subtle" size="sm"><TabTrigger value="designs">Designs</TabTrigger><TabTrigger value="inspos">Inspos</TabTrigger></TabList></Tabs></div>
      <Tabs :model-value="theme" aria-label="Color theme" @update:model-value="setColorScheme"><TabList variant="subtle" size="sm"><TabTrigger value="dark"><template #prefix><span class="lucide-moon size-3.5" /></template>Dark</TabTrigger><TabTrigger value="light"><template #prefix><span class="lucide-sun size-3.5" /></template>Light</TabTrigger></TabList></Tabs>
    </header>
    <main class="workspace-main">
      <div class="workspace-toolbar">
        <div class="search-control"><FormControl ref="searchInput" v-model="search" size="md" :placeholder="collection === 'designs' ? 'Find a project or round…' : 'Find inspiration…'" aria-label="Search workspace"><template #prefix><span class="lucide-search size-4 text-ink-gray-5" /></template></FormControl></div>
        <p class="workspace-count" role="status">{{ collection === 'designs' ? `${visibleProjects.length} ${visibleProjects.length === 1 ? 'project' : 'projects'} · ${roundCount} saved rounds` : `${visibleInspos.length} inspirations` }}</p>
        <div v-if="collection === 'designs'" class="status-control"><FormControl v-model="status" type="select" size="md" :options="statusOptions" aria-label="Filter status" /></div>
        <div v-if="collection === 'designs'" class="sort-control"><FormControl v-model="sort" type="select" size="md" :options="sortOptions" aria-label="Sort projects" /></div>
      </div>
      <div v-if="collection === 'designs' && visibleProjects.length" class="project-grid">
        <ProjectCard v-for="(project, index) in visibleProjects" :key="project.id" :project="project" :theme="theme" :index="index" @preview="show('preview', $event)" @compare="show('compare', $event)" @notes="show('notes', $event)" @command="show('command', $event)" @delete="deleting = $event" />
      </div>
      <div v-else-if="collection === 'inspos' && visibleInspos.length" class="project-grid">
        <article v-for="inspo in visibleInspos" :key="inspo.slug" class="inspo-card"><a v-if="inspo.image" :href="inspoUrl(inspo)"><img :src="inspoUrl(inspo)" :alt="inspo.title" loading="lazy" /></a><div class="project-content"><h2>{{ inspo.title }}</h2><p>{{ inspo.notes }}</p><p class="inspo-tags">{{ inspo.tags?.join(' · ') }}</p><Button v-if="inspo.url" label="Open source" :href="inspo.url" variant="outline" /></div></article>
      </div>
      <section v-else class="workspace-empty"><span :class="collection === 'inspos' ? 'lucide-bookmark' : 'lucide-search'" class="size-6" /><h2>{{ collection === 'inspos' && !inspos.length ? 'A place for your inspiration' : 'No matches' }}</h2><p>{{ collection === 'inspos' && !inspos.length ? 'Share an image or link in chat and ask to save it as inspiration.' : 'Try another search or clear the filters.' }}</p><Button v-if="search || status" label="Clear filters" variant="outline" @click="search = ''; status = ''" /></section>
    </main>
    <WorkspaceDialogs ref="dialogs" :theme="theme" />
    <Dialog :model-value="Boolean(deleting)" title="Delete round" size="sm" @update:model-value="closeDelete">
      <template #body-content>
        <p class="text-p-sm text-ink-gray-7">Move <strong>{{ deleting?.slug }}</strong> to .trash? You can restore it from there.</p>
        <p v-if="deleteError" class="mt-2 text-p-sm text-ink-red-4" role="alert">{{ deleteError }}</p>
      </template>
      <template #actions>
        <div class="flex justify-end gap-2"><Button label="Cancel" variant="ghost" @click="closeDelete" /><Button label="Delete" variant="solid" theme="red" :loading="deleteBusy" @click="deleteRound" /></div>
      </template>
    </Dialog>
  </div>
</template>
<script setup>
import { computed, onMounted, onUnmounted, ref, watch } from 'vue'
import { Button, Dialog, FormControl, Tabs, TabList, TabTrigger, useColorScheme } from 'frappe-ui'
import ProjectCard from './ProjectCard.vue'
import WorkspaceDialogs from './WorkspaceDialogs.vue'
import { groupProjects, sortOptions, statusOptions } from './data'
import snapshot from './snapshot.json'
import './workspace.css'
const rounds = window.__DESIGN_ROUNDS__ || snapshot.rounds
const inspos = window.__DESIGN_INSPOS__ || snapshot.inspos
const { resolvedColorScheme: theme, setColorScheme } = useColorScheme()
const collection = ref('designs'), search = ref(''), status = ref(''), dialogs = ref(null), searchInput = ref(null)
const sort = ref(localStorage.getItem('design-workspace-sort') || 'newest')
const deleting = ref(null), deleteBusy = ref(false), deleteError = ref('')
const projects = groupProjects(rounds)
const byNewest = (a, b) => b.updatedAt - a.updatedAt
const byName = (a, b) => a.title.localeCompare(b.title)
const titleMatch = project => Number(project.title.toLowerCase().includes(search.value.trim().toLowerCase()))
const visibleProjects = computed(() => projects.filter(matchesProject).toSorted((a, b) => titleMatch(b) - titleMatch(a) || (sort.value === 'name' ? byName : byNewest)(a, b)))
const roundCount = computed(() => visibleProjects.value.reduce((count, project) => count + project.history.length, 0))
const visibleInspos = computed(() => inspos.filter(item => [item.title, item.notes, ...(item.tags || [])].join(' ').toLowerCase().includes(search.value.toLowerCase())))
function matchesProject(project) {
  const query = search.value.trim().toLowerCase()
  return project.history.some(round => (!status.value || round.status === status.value) && [project.title, project.description, round.slug, round.objective, round.feedback].join(' ').toLowerCase().includes(query))
}
function show(mode, item) { dialogs.value.show(mode, item) }
function inspoUrl(item) { return `/inspos/${encodeURIComponent(item.slug)}/${encodeURIComponent(item.image)}` }
function onKey(event) {
  if ((event.metaKey || event.ctrlKey) && event.key === 'k') {
    event.preventDefault()
    document.querySelector('[aria-label="Search workspace"]')?.focus()
  }
}
watch(sort, value => localStorage.setItem('design-workspace-sort', value))
const closeDelete = () => {
  deleting.value = null
  deleteError.value = ''
}
const deleteRound = async () => {
  deleteBusy.value = true
  deleteError.value = ''

  const response = await fetch(`/mockups/api/rounds/${encodeURIComponent(deleting.value.slug)}`, { method: 'DELETE' }).catch(() => null)

  if (response?.ok) return location.reload()

  deleteBusy.value = false
  deleteError.value = response ? await response.text() : 'Deleting needs the dev server (bun dev).'
}
onMounted(() => document.addEventListener('keydown', onKey))
onUnmounted(() => document.removeEventListener('keydown', onKey))
</script>
