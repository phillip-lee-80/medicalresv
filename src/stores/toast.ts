import { defineStore } from 'pinia'
import { ref } from 'vue'

export interface ToastItem {
  id: number
  type: 'success' | 'error' | 'warning' | 'info'
  message: string
}

export const useToastStore = defineStore('toast', () => {
  const items = ref<ToastItem[]>([])
  let nextId = 1

  function show(message: string, type: ToastItem['type'] = 'info', duration = 3200) {
    const id = nextId++
    items.value.push({ id, type, message })
    window.setTimeout(() => {
      dismiss(id)
    }, duration)
  }

  function dismiss(id: number) {
    items.value = items.value.filter((t) => t.id !== id)
  }

  return {
    items,
    show,
    dismiss,
    success: (msg: string) => show(msg, 'success'),
    error: (msg: string) => show(msg, 'error', 4500),
    warning: (msg: string) => show(msg, 'warning', 4000),
    info: (msg: string) => show(msg, 'info'),
  }
})
