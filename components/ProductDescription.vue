<script setup lang="ts">
import { descriptionBlocks } from '~/utils/product-description'

const props = defineProps<{ description?: string | null }>()
const blocks = computed(() => descriptionBlocks(props.description))
</script>

<template>
  <div v-if="blocks.length" class="space-y-2 break-words">
    <template v-for="(block, index) in blocks" :key="index">
      <component
        :is="block.ordered ? 'ol' : 'ul'"
        v-if="block.type === 'list'"
        class="space-y-1 ps-5"
        :class="block.ordered ? 'list-decimal' : 'list-disc'"
      >
        <li v-for="(spans, item) in block.items" :key="item" class="whitespace-pre-line">
          <span v-for="(span, segment) in spans" :key="segment" :class="{ 'font-semibold': span.bold, italic: span.italic }">{{ span.text }}</span>
        </li>
      </component>
      <component :is="block.type === 'heading' ? 'h3' : 'p'" v-else class="whitespace-pre-line" :class="{ 'text-sm font-semibold text-brand-charcoal': block.type === 'heading' }">
        <span v-for="(span, item) in block.spans" :key="item" :class="{ 'font-semibold': span.bold, italic: span.italic }">{{ span.text }}</span>
      </component>
    </template>
  </div>
</template>
