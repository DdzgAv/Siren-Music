<script setup lang="ts">
import AvatarCropDialog from './AvatarCropDialog.vue'
import { ref, shallowRef, useTemplateRef } from 'vue'
import ProfileAvatar from '@/components/common/ProfileAvatar.vue'
import { avatar, saveAvatar } from '@/composables/useAvatar'

const field = useTemplateRef<HTMLInputElement>('field')
const pending = shallowRef<File>()
const error = ref('')
async function reset() {
  error.value = ''
  try {
    await saveAvatar()
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : '无法恢复默认头像'
  }
}
function choose() {
  const file = field.value?.files?.[0]
  if (!file || !field.value) return
  field.value.value = ''
  error.value = ''
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
    error.value = '请选择 JPG、PNG 或 WebP 图片'
    return
  }
  pending.value = file
}
</script>
<template>
  <div class="row">
    <div class="portrait">
      <button type="button" aria-label="选择头像" @click="field?.click()">
        <ProfileAvatar />
      </button>
      <strong>头像</strong>
    </div>
    <input
      ref="field"
      type="file"
      hidden
      accept="image/jpeg,image/png,image/webp"
      @change="choose"
    />
    <div class="actions">
      <button v-if="avatar" @click="reset">恢复默认</button>
      <button class="choice" @click="field?.click()">更换头像</button>
    </div>
  </div>
  <p v-if="error" role="alert">{{ error }}</p>
  <AvatarCropDialog v-if="pending" :file="pending" @close="pending = undefined" />
</template>
<style scoped>
.portrait {
  display: flex;
  align-items: center;
  gap: 16px;
}
.portrait button {
  width: 64px;
  height: 64px;
  border-radius: 50%;
}
</style>
