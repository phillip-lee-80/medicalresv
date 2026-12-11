<script setup lang="ts">
import { ref, watch } from 'vue'
import { X, Megaphone, Trash2 } from 'lucide-vue-next'
import { useReservationStore } from '@/stores/reservations'
import { useToastStore } from '@/stores/toast'
import type { DailyNotice, NoticeRestriction } from '@/types'

const props = defineProps<{
  open: boolean
  initialDate: string
  editingNotice?: DailyNotice | null
}>()

const emit = defineEmits<{
  close: []
}>()

const store = useReservationStore()
const toast = useToastStore()

const noticeDate = ref(props.initialDate)
const content = ref('')
const restriction = ref<NoticeRestriction>('none')
const saving = ref(false)

watch(
  () => [props.open, props.initialDate, props.editingNotice],
  () => {
    if (!props.open) return
    if (props.editingNotice) {
      noticeDate.value = props.editingNotice.notice_date
      content.value = props.editingNotice.content
      restriction.value = props.editingNotice.restriction
    } else {
      noticeDate.value = props.initialDate
      content.value = ''
      restriction.value = 'none'
    }
  },
  { immediate: true },
)

async function handleSave() {
  if (!content.value.trim()) {
    toast.warning('공지 내용을 입력해주세요.')
    return
  }
  saving.value = true
  try {
    await store.saveNotice(
      {
        notice_date: noticeDate.value,
        content: content.value.trim(),
        restriction: restriction.value,
      },
      props.editingNotice?.id,
    )
    toast.success(props.editingNotice ? '일자별 공지가 수정되었습니다.' : '일자별 공지가 등록되었습니다.')
    emit('close')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '공지 저장에 실패했습니다.')
  } finally {
    saving.value = false
  }
}

async function handleDelete() {
  if (!props.editingNotice) return
  if (!window.confirm('이 공지 배너를 삭제하시겠습니까?')) return
  saving.value = true
  try {
    await store.deleteNotice(props.editingNotice.id)
    toast.success('공지가 삭제되었습니다.')
    emit('close')
  } catch (e) {
    toast.error(e instanceof Error ? e.message : '공지 삭제에 실패했습니다.')
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <Teleport to="body">
    <div
      v-if="open"
      class="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      @mousedown.self="emit('close')"
    >
      <div class="w-full max-w-md overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
        <div class="flex items-center justify-between border-b border-rose-100 bg-rose-50 px-5 py-4">
          <div class="flex items-center gap-2">
            <Megaphone class="h-4 w-4 text-rose-600" />
            <h2 class="text-sm font-bold text-rose-950">
              {{ editingNotice ? '일자별 공지 수정' : '일자별 공지 / 휴무 배너 등록' }}
            </h2>
          </div>
          <button
            type="button"
            class="rounded-lg p-1 text-rose-400 hover:bg-rose-100 hover:text-rose-700"
            @click="emit('close')"
          >
            <X class="h-4 w-4" />
          </button>
        </div>

        <form class="space-y-4 p-5" @submit.prevent="handleSave">
          <div>
            <label class="mb-1 block text-xs font-semibold text-slate-700">적용 날짜</label>
            <input
              v-model="noticeDate"
              type="date"
              required
              class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold text-slate-700">진료 제한 유형</label>
            <select
              v-model="restriction"
              class="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            >
              <option value="none">일반 공지 (예약 제한 없음)</option>
              <option value="morning_only">오전 진료만 운영 (오후 예약 시 경고)</option>
              <option value="afternoon_only">오후 진료만 운영 (오전 예약 시 경고)</option>
              <option value="closed">종일 휴진 (예약 시 경고)</option>
            </select>
          </div>

          <div>
            <label class="mb-1 block text-xs font-semibold text-slate-700">공지 내용</label>
            <textarea
              v-model="content"
              rows="3"
              required
              placeholder="예: 첨단재생 실사로 오전진료만 합니다. / 김OO 선생님 휴무 (CO2 잡지마세요)"
              class="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-rose-400 focus:ring-2 focus:ring-rose-100"
            />
          </div>

          <div class="flex items-center justify-between pt-2">
            <button
              v-if="editingNotice"
              type="button"
              :disabled="saving"
              class="inline-flex items-center gap-1 rounded-xl border border-rose-200 px-3 py-2 text-xs font-semibold text-rose-600 hover:bg-rose-50"
              @click="handleDelete"
            >
              <Trash2 class="h-3.5 w-3.5" />
              삭제
            </button>
            <span v-else />
            <div class="flex gap-2">
              <button
                type="button"
                class="rounded-xl border border-slate-300 px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-100"
                @click="emit('close')"
              >
                취소
              </button>
              <button
                type="submit"
                :disabled="saving"
                class="rounded-xl bg-rose-600 px-4 py-2 text-sm font-semibold text-white hover:bg-rose-700 disabled:opacity-60"
              >
                {{ saving ? '저장 중...' : '저장' }}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  </Teleport>
</template>
