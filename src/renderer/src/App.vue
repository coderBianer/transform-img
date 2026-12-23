<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import PopupView from './views/PopupView.vue'
import SettingsView from './views/SettingsView.vue'

const hash = ref(window.location.hash || '#/settings')

const onHashChange = (): void => {
  hash.value = window.location.hash || '#/settings'
}

onMounted(() => {
  window.addEventListener('hashchange', onHashChange)
})

onUnmounted(() => {
  window.removeEventListener('hashchange', onHashChange)
})

const isPopup = computed(() => hash.value.startsWith('#/popup'))
</script>

<template>
  <PopupView v-if="isPopup" />
  <SettingsView v-else />
</template>
