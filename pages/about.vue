<script setup lang="ts">
useSeoMeta({
  title: 'Our Craft & Heritage | K. Fabrics Pakistan',
  description: 'K. Fabrics Studio in Faisalabad: ready-to-wear ladies suits and custom fit, delivered to selected major cities in Pakistan.',
  ogTitle: 'Our Craft & Heritage | K. Fabrics Minimalist Luxury',
  ogDescription: 'Ready-to-wear ladies suits and custom fit from K. Fabrics Studio, Faisalabad — visits by appointment.',
  ogImage: 'https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=1200&q=80',
  twitterCard: 'summary_large_image',
})
</script>

<template>
  <div class="bg-brand-white min-h-screen">
    <!-- Breadcrumb -->
    <div class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
      <nav class="flex items-center space-x-2 rtl:space-x-reverse text-[13px] uppercase tracking-luxury text-brand-muted">
        <NuxtLink to="/" class="hover:text-brand-charcoal transition-colors">{{ $tr("Home") }}</NuxtLink>
        <span>/</span>
        <span class="text-brand-charcoal font-semibold">{{ $tr("About Us") }}</span>
      </nav>
    </div>

    <!-- Editorial Hero -->
    <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16 text-center">
      <span class="text-[13px] uppercase tracking-[0.3em] text-brand-gold font-semibold block mb-3">
        {{ $tr("The K. Fabrics Atelier") }}
      </span>
      <h1 class="font-serif text-3xl sm:text-5xl lg:text-6xl text-brand-charcoal font-normal max-w-4xl mx-auto leading-tight">
        {{ $tr("Pure Textures. Tailored Mastery. Timeless Silhouettes.") }}
      </h1>
      <p class="mt-6 text-xs sm:text-sm text-brand-muted max-w-2xl mx-auto leading-relaxed font-light">
        {{ $tr("K. Fabrics Studio is based in Faisalabad, in the textile heart of Pakistan. We make ready-to-wear ladies suits and custom-fit pieces to your measurements, and dispatch to selected major cities.") }}
      </p>
    </section>

    <!-- Visual Story Split 1 -->
    <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-10">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
        <div class="lg:col-span-6 relative aspect-[4/5] bg-brand-cream overflow-hidden border border-brand-border">
          <ProductImage
            src="https://images.unsplash.com/photo-1558769132-cb1aea458c5e?auto=format&fit=crop&w=1000&q=80"
            :alt="$tr('Artisanal Fabric Weaving')"
            :width="800" :height="1000" sizes="sm:90vw lg:45vw"
            class="w-full h-full object-cover"
          />
          <div class="absolute bottom-4 start-4 bg-brand-white/95 px-4 py-2 border border-brand-border text-[13px] uppercase tracking-luxury font-medium text-brand-charcoal">
            {{ $tr("Textile Roots · Faisalabad, Pakistan") }}
          </div>
        </div>

        <div class="lg:col-span-6 space-y-6">
          <span class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold block">
            {{ $tr("Chapter 01 · The Fiber Standard") }}
          </span>
          <h2 class="font-serif text-2xl sm:text-4xl text-brand-charcoal leading-snug">
            {{ $tr("Weaving with Zero Synthetic Fillers") }}
          </h2>
          <p class="text-xs sm:text-sm text-brand-muted leading-relaxed font-light">
            {{ $tr("Each product page states the fabric and pieces included, so you know exactly what you are ordering before you pay.") }}
          </p>
          <p class="text-xs sm:text-sm text-brand-muted leading-relaxed font-light">
            {{ $tr("Ready-to-wear orders are dispatched in 1–3 working days and delivered in 2–5 days. Custom fit stitching takes 7–10 working days after your advance payment is verified.") }}
          </p>
          <div class="pt-4 border-t border-brand-border grid grid-cols-2 gap-4">
            <div>
              <p class="font-serif text-2xl text-brand-charcoal font-bold">Rs. 300</p>
              <p class="text-[13px] uppercase tracking-wider text-brand-muted">{{ $tr("Flat delivery, every order") }}</p>
            </div>
            <div>
              <p class="font-serif text-2xl text-brand-charcoal font-bold">7–10</p>
              <p class="text-[13px] uppercase tracking-wider text-brand-muted">{{ $tr("Working days for custom fit") }}</p>
            </div>
          </div>
        </div>
      </div>
    </section>

    <!-- Visual Story Split 2 -->
    <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 bg-brand-cream/40 my-12 border-y border-brand-border">
      <div class="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-16 items-center">
        <div class="lg:col-span-6 order-2 lg:order-1 space-y-6">
          <span class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold block">
            {{ $tr("Chapter 02 · The Bespoke Atelier") }}
          </span>
          <h2 class="font-serif text-2xl sm:text-4xl text-brand-charcoal leading-snug">
            {{ $tr("Precision Tailoring, Individualized to You") }}
          </h2>
          <p class="text-xs sm:text-sm text-brand-muted leading-relaxed font-light">
            {{ $tr("No two women possess the same silhouette, yet mass-produced off-the-rack sizing forces compromise. At K. Fabrics, our master tailors (*Ustaads*) bridge centuries of eastern dressmaking tradition with modern minimalist design.") }}
          </p>
          <p class="text-xs sm:text-sm text-brand-muted leading-relaxed font-light">
            {{ $tr("Choose a standard size, or custom fit with your own measurements. Custom fit orders start with a 30% advance; cutting begins only after we verify your payment, and the remaining 70% is cash on delivery.") }}
          </p>
          <div class="pt-2">
            <NuxtLink
              to="/stitching"
              class="inline-flex items-center px-6 py-3 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury hover:bg-brand-gold transition-colors font-medium space-x-2 rtl:space-x-reverse"
            >
              <span>{{ $tr("Explore Bespoke Stitching") }}</span>
              <span>→</span>
            </NuxtLink>
          </div>
        </div>

        <div class="lg:col-span-6 order-1 lg:order-2 relative aspect-[4/5] bg-brand-cream overflow-hidden border border-brand-border">
          <ProductImage
            src="https://images.unsplash.com/photo-1594938298603-c8148c4dae35?auto=format&fit=crop&w=1000&q=80"
            :alt="$tr('Tailoring Atelier Craftsmanship')"
            :width="800" :height="1000" sizes="sm:90vw lg:45vw"
            class="w-full h-full object-cover"
            />
          <div class="absolute bottom-4 end-4 bg-brand-white/95 px-4 py-2 border border-brand-border text-[13px] uppercase tracking-luxury font-medium text-brand-charcoal">
            {{ $tr("The Cutting Table · Master Pattern Drafting") }}
          </div>
        </div>
      </div>
    </section>

    <!-- 3 Pillars of K. Fabrics -->
    <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16">
      <div class="text-center max-w-xl mx-auto mb-12">
        <span class="text-[13px] uppercase tracking-luxury text-brand-gold font-semibold block mb-2">
          {{ $tr("Core Commitments") }}
        </span>
        <h3 class="font-serif text-2xl sm:text-3xl text-brand-charcoal">
          {{ $tr("The Three Pillars of Our Promise") }}
        </h3>
      </div>

      <div class="grid grid-cols-1 md:grid-cols-3 gap-8">
        <div class="p-8 border border-brand-border bg-brand-cream/20 space-y-3">
          <span class="text-xs font-mono text-brand-gold font-bold">{{ $tr("01 / INTEGRITY") }}</span>
          <h4 class="font-serif text-lg text-brand-charcoal font-semibold">{{ $tr("Authentic Fabrics Only") }}</h4>
          <p class="text-xs text-brand-muted leading-relaxed font-light">
            {{ $tr("Every thread count, fabric composition, and dye method stated on our product pages is exact. What you read is what touches your skin.") }}
          </p>
        </div>

        <div class="p-8 border border-brand-border bg-brand-cream/20 space-y-3">
          <span class="text-xs font-mono text-brand-gold font-bold">{{ $tr("02 / ARTISAN FAIRNESS") }}</span>
          <h4 class="font-serif text-lg text-brand-charcoal font-semibold">{{ $tr("Dignified Craftsmanship") }}</h4>
          <p class="text-xs text-brand-muted leading-relaxed font-light">
            {{ $tr("Our atelier masters, stitchers, and hand-embroiders earn fair living wages in comfortable, well-lit workshops, upholding generational pride.") }}
          </p>
        </div>

        <div class="p-8 border border-brand-border bg-brand-cream/20 space-y-3">
          <span class="text-xs font-mono text-brand-gold font-bold">{{ $tr("03 / FIT GUARANTEE") }}</span>
          <h4 class="font-serif text-lg text-brand-charcoal font-semibold">{{ $tr("Post-Delivery Fit Care") }}</h4>
          <p class="text-xs text-brand-muted leading-relaxed font-light">
            {{ $tr("If your custom garment differs from the agreed fit, you can report the issue for the atelier to review.") }}
          </p>
        </div>
      </div>
    </section>

    <!-- Bottom CTA Strip -->
    <section class="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-center border-t border-brand-border">
      <h3 class="font-serif text-2xl sm:text-3xl text-brand-charcoal mb-4">
        {{ $tr("Experience the Art of Eastern Tailoring") }}
      </h3>
      <p class="text-xs text-brand-muted max-w-md mx-auto mb-6">
        {{ $tr("Browse our newest Pret collection or submit your unstitched fabric for expert atelier finishing.") }}
      </p>
      <div class="flex flex-col sm:flex-row items-center justify-center gap-4">
        <NuxtLink
          to="/shop"
          class="w-full sm:w-auto px-8 py-3.5 bg-brand-charcoal text-white text-[13px] uppercase tracking-luxury hover:bg-brand-gold transition-colors font-medium"
        >
          {{ $tr("View Collection") }}
        </NuxtLink>
        <NuxtLink
          to="/stitching"
          class="w-full sm:w-auto px-8 py-3.5 bg-white border border-brand-charcoal text-brand-charcoal text-[13px] uppercase tracking-luxury hover:bg-brand-cream transition-colors font-medium"
        >
          {{ $tr("Book Custom Stitching") }}
        </NuxtLink>
      </div>
    </section>
  </div>
</template>
