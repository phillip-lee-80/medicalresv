<script setup lang="ts">
import { onMounted } from 'vue'
import { useAuthStore } from '@/stores/auth'
import ToastContainer from '@/components/ToastContainer.vue'

const auth = useAuthStore()

onMounted(async () => {
  await auth.initialize()
})
</script>

<template>
  <div class="min-h-screen bg-slate-50 text-slate-900">
    <div
      v-if="!auth.initialized"
      class="flex min-h-screen items-center justify-center bg-slate-50"
    >
      <div class="flex flex-col items-center gap-3">
        <div
          class="h-10 w-10 animate-spin rounded-full border-4 border-emerald-200 border-t-emerald-600"
        />
        <p class="text-sm font-medium text-slate-600">봄드림 항노화센터 시스템 로딩 중...</p>
      </div>
    </div>
    <RouterView v-else />
    <ToastContainer />
  </div>
</template>
