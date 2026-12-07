<script setup lang="ts">
/** Material icon, see https://fonts.google.com/icons (e.g. <MIcon name="save" />). */
defineProps<{ name: string }>()
</script>

<template>
  <span class="icon"
    ><i class="material-icons" aria-hidden="true">{{ name }}</i></span
  >
</template>
