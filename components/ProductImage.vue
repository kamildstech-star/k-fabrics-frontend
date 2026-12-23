<script setup lang="ts">
import {
  htmlSizes,
  isOptimizableImage,
  mediaSrcset,
  normalizeProductMedia,
  parseImageDomains,
  pickMediaUrl,
  productPlaceholder,
  type MediaPurpose,
  type ProductMediaInput,
} from '~/utils/product-media'

defineOptions({ inheritAttrs: false })

const props = withDefaults(defineProps<{
  /** Plain URL (old API) or a media object (new media API). */
  src?: ProductMediaInput
  alt?: string
  width: number
  height: number
  sizes?: string
  loading?: 'lazy' | 'eager'
  fit?: 'cover' | 'inside'
  /** Which backend rendition to prefer when the API supplies several. */
  purpose?: MediaPurpose
}>(), { loading: 'lazy', fit: 'cover', purpose: 'card', alt: '' })

const config = useRuntimeConfig()
const domains = computed(() =>
  parseImageDomains(config.public.imageDomains, config.public.apiBase))

const media = computed(() => normalizeProductMedia(props.src))
const displayAlt = computed(() => props.alt || media.value?.altText || '')
const purposeUrl = computed(() => pickMediaUrl(media.value, props.purpose))
const backendSrcset = computed(() => mediaSrcset(media.value))

// optimized: backend srcset, or NuxtImg/IPX when the host is allowlisted.
// original:  plain <img> at the API URL (unknown host, or IPX failed).
// placeholder: nothing usable / load failed.
const rawImage = ref<HTMLImageElement | null>(null)
const loadStage = ref<'optimized' | 'original' | 'placeholder'>('optimized')
watch(() => props.src, () => { loadStage.value = 'optimized' })

const useBackendSrcset = computed(() =>
  loadStage.value === 'optimized' && Boolean(backendSrcset.value))
const useNuxtImg = computed(() =>
  loadStage.value === 'optimized'
  && !backendSrcset.value
  && isOptimizableImage(purposeUrl.value, domains.value))
const plainSource = computed(() =>
  loadStage.value === 'placeholder' || !media.value
    ? productPlaceholder
    : loadStage.value === 'original'
      ? media.value.url
      : purposeUrl.value)

onMounted(() => {
  if (rawImage.value?.complete && rawImage.value.naturalWidth === 0) loadStage.value = 'placeholder'
})
</script>

<template>
  <img
    v-if="useBackendSrcset"
    ref="rawImage"
    v-bind="$attrs"
    :src="purposeUrl"
    :srcset="backendSrcset"
    :sizes="htmlSizes(sizes)"
    :alt="displayAlt"
    :width="width"
    :height="height"
    :loading="loading"
    decoding="async"
    @error="loadStage = 'original'"
  >
  <NuxtImg
    v-else-if="useNuxtImg"
    v-bind="$attrs"
    :src="purposeUrl"
    :alt="displayAlt"
    :width="width"
    :height="height"
    :sizes="sizes"
    :loading="loading"
    decoding="async"
    format="webp"
    :fit="fit"
    @error="loadStage = 'original'"
  />
  <img
    v-else
    ref="rawImage"
    v-bind="$attrs"
    :src="plainSource"
    :alt="displayAlt"
    :width="width"
    :height="height"
    :loading="loading"
    decoding="async"
    @error="loadStage = 'placeholder'"
  >
</template>
