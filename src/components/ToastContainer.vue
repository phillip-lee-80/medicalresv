<script setup lang="ts">
import { CheckCircle2, AlertCircle, AlertTriangle, Info, X } from 'lucide-vue-next'
import { useToastStore } from '@/stores/toast'

const toast = useToastStore()

const styleMap = {
  success: 'bg-emerald-900 text-white border-emerald-700',
  error: 'bg-rose-900 text-white border-rose-700',
  warning: 'bg-amber-900 text-white border-amber-700',
  info: 'bg-slate-800 text-white border-slate-700',
}
</script>

<template>
  <div class="pointer-events-none fixed right-4 bottom-4 z-50 flex flex-col gap-2">
    <TransitionGroup
      enter-active-class="transition duration-200 ease-out"
      enter-from-class="translate-y-2 opacity-0"
      enter-to-class="translate-y-0 opacity-100"
      leave-active-class="transition duration-150 ease-in"
      leave-from-class="opacity-100"
      leave-to-class="translate-y-1 opacity-0"
    >
      <div
        v-for="item in toast.items"
        :key="item.id"
        :class="styleMap[item.type]"
        class="pointer-events-auto flex max-w-sm items-center gap-2.5 rounded-xl border px-4 py-3 text-sm shadow-lg"
      >
        <CheckCircle2 v-if="item.type === 'success'" class="h-4 w-4 shrink-0 text-emerald-300" />
        <AlertCircle v-else-if="item.type === 'error'" class="h-4 w-4 shrink-0 text-rose-300" />
        <AlertTriangle v-else-if="item.type === 'warning'" class="h-4 w-4 shrink-0 text-amber-300" />
        <Info v-else class="h-4 w-4 shrink-0 text-sky-300" />
        <span class="leading-snug">{{ item.message }}</span>
        <button
          type="button"
          class="ml-auto rounded p-0.5 text-white/70 hover:bg-white/10 hover:text-white"
          @click="toast.dismiss(item.id)"
        >
          <X class="h-3.5 w-3.5" />
        </button>
      </div>
    </TransitionGroup>
  </div>
</template>
