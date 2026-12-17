<script setup lang="ts">
import { ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'

const router = useRouter()
const route = useRoute()
const password = ref('')
const error = ref('')
const pending = ref(false)

async function login() {
  pending.value = true
  error.value = ''
  const response = await fetch(`${import.meta.env.BASE_URL}__slidev/auth`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password: password.value }),
  }).catch(() => null)
  password.value = ''
  pending.value = false
  if (response?.status !== 204) {
    error.value = response?.status === 401
      ? 'Incorrect password.'
      : 'Unable to sign in. Try again.'
    return
  }
  const next = route.query.next
  await router.replace(typeof next === 'string' && /^\/[\w/-]+$/.test(next) && !next.startsWith('//')
    ? next
    : '/entry')
}
</script>

<template>
  <div class="min-h-full flex items-center justify-center p-6">
    <form class="flex flex-col gap-4" @submit.prevent="login">
      <label for="password">Presenter password</label>
      <input id="password" v-model="password" type="password" autocomplete="current-password" class="rounded bg-gray:10 p-3" required>
      <p v-if="error" role="alert">
        {{ error }}
      </p>
      <button class="rounded bg-gray:20 p-3" :disabled="pending">
        Sign in
      </button>
      <RouterLink to="/">View slides</RouterLink>
    </form>
  </div>
</template>
