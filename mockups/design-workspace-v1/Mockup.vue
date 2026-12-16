<template>
  <div class="design-workspace">
    <header class="workspace-header">
      <div class="workspace-heading"><h1><svg class="brand-mark" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect width="24" height="24" rx="6" fill="currentColor" /><rect x="9" y="5.5" width="9.5" height="9.5" rx="2.5" fill="var(--surface-base)" fill-opacity=".4" /><rect x="5.5" y="9" width="9.5" height="9.5" rx="2.5" fill="var(--surface-base)" /></svg>Design workspace</h1><Tabs v-model="collection"><TabList variant="subtle" size="sm"><TabTrigger value="designs">Designs</TabTrigger><TabTrigger value="inspos">Inspos</TabTrigger><TabTrigger value="audits">Audits</TabTrigger></TabList></Tabs></div>
      <Tabs :model-value="theme" aria-label="Color theme" @update:model-value="setColorScheme"><TabList variant="subtle" size="sm"><TabTrigger value="dark"><template #prefix><span class="lucide-moon size-3.5" /></template>Dark</TabTrigger><TabTrigger value="light"><template #prefix><span class="lucide-sun size-3.5" /></template>Light</TabTrigger></TabList></Tabs>
    </header>
    <main v-if="openAudit" class="workspace-main">
      <AuditView :audit="openAudit" @back="closeAudit" />
    </main>

    <main v-else class="workspace-main">
      <div class="workspace-toolbar">
        <div class="search-control"><FormControl ref="searchInput" v-model="search" size="md" :placeholder="searchPlaceholder" aria-label="Search workspace"><template #prefix><span class="lucide-search size-4 text-ink-gray-5" /></template></FormControl></div>
        <p class="workspace-count" role="status">{{ countLabel }}</p>
        <div v-if="collection === 'designs'" class="status-control"><FormControl v-model="status" type="select" size="md" :options="statusOptions" aria-label="Filter status" /></div>
        <div v-if="collection === 'designs'" class="sort-control"><FormControl v-model="sort" type="select" size="md" :options="sortOptions" aria-label="Sort projects" /></div>
      </div>
      <div v-if="collection === 'designs' && visibleProjects.length" class="project-grid">
        <ProjectCard v-for="(project, index) in visibleProjects" :key="project.id" :project="project" :theme="theme" :index="index" @preview="show('preview', $event)" @compare="show('compare', $event)" @notes="show('notes', $event)" @command="show('command', $event)" @delete="deleting = $event" />
      </div>
      <div v-else-if="collection === 'inspos' && visibleInspos.length" class="project-grid">
        <article v-for="inspo in visibleInspos" :key="inspo.slug" class="inspo-card"><a v-if="inspo.image" :href="inspoUrl(inspo)"><img :src="inspoUrl(inspo)" :alt="inspo.title" loading="lazy" /></a><div class="project-content"><h2>{{ inspo.title }}</h2><p>{{ inspo.notes }}</p><p class="inspo-tags">{{ inspo.tags?.join(' · ') }}</p><Button v-if="inspo.url" label="Open source" :href="inspo.url" variant="outline" /></div></article>
      </div>
      <div v-else-if="collection === 'audits' && visibleAudits.length" class="project-grid">
        <article v-for="audit in visibleAudits" :key="audit.slug" class="audit-card">
          <a :href="`/audits/${audit.slug}`" class="audit-card-link" @click.prevent="navigate('audits', audit.slug)">
            <img v-if="audit.screens.length" :src="auditCover(audit)" :alt="audit.title" loading="lazy" />

            <div class="project-content">
              <h2>{{ audit.title }}</h2>
              <p class="project-meta">{{ [audit.app, audit.target, audit.date].filter(Boolean).join(' · ') }}</p>
              <p class="audit-counts"><span v-for="count in priorityCounts(audit)" :key="count.label"><span class="audit-dot" :class="count.tone" />{{ count.value }} {{ count.label }}</span></p>
            </div>
          </a>
        </article>
      </div>

      <section v-else class="workspace-empty"><span :class="emptyState.icon" class="size-6" /><h2>{{ emptyState.title }}</h2><p>{{ emptyState.text }}</p><Button v-if="search || status" label="Clear filters" variant="outline" @click="search = ''; status = ''" /></section>
    </main>
    <WorkspaceDialogs ref="dialogs" :theme="theme" />
    <Dialog :model-value="Boolean(deleting)" title="Delete round" size="sm" @update:model-value="closeDelete">
      <template #body-content>
        <p class="text-p-sm text-ink-gray-7">Move <strong>{{ deleting?.slug }}</strong> to .trash? You can restore it from there.</p>
        <p v-if="deleteError" class="mt-2 text-p-sm text-ink-red-6" role="alert">{{ deleteError }}</p>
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
import AuditView from './AuditView.vue'
import ProjectCard from './ProjectCard.vue'
import WorkspaceDialogs from './WorkspaceDialogs.vue'
import { groupProjects, sortOptions, statusOptions } from './data'
import snapshot from './snapshot.json'
import './workspace.css'
const rounds = window.__DESIGN_ROUNDS__ || snapshot.rounds
const inspos = window.__DESIGN_INSPOS__ || snapshot.inspos
const audits = window.__DESIGN_AUDITS__ || snapshot.audits || []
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
const visibleAudits = computed(() => audits.filter(audit => [audit.title, audit.app, audit.target, audit.source].join(' ').toLowerCase().includes(search.value.trim().toLowerCase())))

const routeFromPath = () => {
  const [section, slug] = location.pathname.split('/').filter(Boolean)

  if (section === 'audits') return { collection: 'audits', slug: slug || null }
  if (section === 'inspos') return { collection: 'inspos', slug: null }

  return { collection: 'designs', slug: null }
}

const initialRoute = routeFromPath()
const auditSlug = ref(initialRoute.slug)

collection.value = initialRoute.collection

const openAudit = computed(() => audits.find(audit => audit.slug === auditSlug.value) || null)

const navigate = (name, slug = null) => {
  const path = name === 'designs' ? '/' : `/${name}${slug ? `/${slug}` : ''}`

  if (location.pathname !== path) history.pushState(null, '', path)

  auditSlug.value = slug
  collection.value = name
}

const onPopState = () => {
  const route = routeFromPath()

  auditSlug.value = route.slug
  collection.value = route.collection
}

const closeAudit = () => navigate('audits')

const auditCover = audit => `/audits/${encodeURIComponent(audit.slug)}/${encodeURIComponent(audit.screens[0].image)}`

const priorityCounts = audit => [
  { label: 'P1', tone: 'tone-1', value: audit.findings.filter(finding => finding.priority === 1).length },
  { label: 'P2', tone: 'tone-2', value: audit.findings.filter(finding => finding.priority === 2).length },
  { label: 'P3', tone: 'tone-3', value: audit.findings.filter(finding => finding.priority === 3).length },
]

const searchPlaceholder = computed(() => ({ designs: 'Find a project or round…', inspos: 'Find inspiration…', audits: 'Find an audit…' })[collection.value])

const countLabel = computed(() => {
  if (collection.value === 'inspos') return `${visibleInspos.value.length} inspirations`
  if (collection.value === 'audits') return `${visibleAudits.value.length} ${visibleAudits.value.length === 1 ? 'audit' : 'audits'}`

  return `${visibleProjects.value.length} ${visibleProjects.value.length === 1 ? 'project' : 'projects'} · ${roundCount.value} saved rounds`
})

const emptyState = computed(() => {
  if (collection.value === 'inspos' && !inspos.length) return { icon: 'lucide-bookmark', title: 'A place for your inspiration', text: 'Share an image or link in chat and ask to save it as inspiration.' }
  if (collection.value === 'audits' && !audits.length) return { icon: 'lucide-clipboard-check', title: 'No audits yet', text: 'Ask for a ui-design audit of a screen and it is saved here.' }

  return { icon: 'lucide-search', title: 'No matches', text: 'Try another search or clear the filters.' }
})

watch(collection, value => {
  if (value !== routeFromPath().collection) navigate(value)
})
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
onMounted(() => {
  document.addEventListener('keydown', onKey)
  window.addEventListener('popstate', onPopState)
})

onUnmounted(() => {
  document.removeEventListener('keydown', onKey)
  window.removeEventListener('popstate', onPopState)
})
</script>
