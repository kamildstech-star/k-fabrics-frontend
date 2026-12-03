<script setup lang="ts">
import { formatPrice } from '~/utils/checkout'

const { delivery, deliveryStatus, refreshDelivery } = useDeliveryCoverage()

useSeoMeta({
  title: 'Shipping & Delivery Policy | Kainat Stiching Pakistan',
  description: 'Check delivery coverage, shipping fees and private order tracking for Kainat Stiching.',
  ogTitle: 'Shipping & Delivery Policy | Kainat Stiching',
  ogDescription: 'Check Kainat Stiching delivery coverage, shipping fees and order tracking.',
})
</script>

<template>
  <div class="bg-brand-white min-h-screen">
    <!-- Breadcrumb -->
    <div class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 pt-8">
      <nav class="flex items-center space-x-2 rtl:space-x-reverse text-[10px] uppercase tracking-luxury text-brand-muted">
        <NuxtLink to="/" class="hover:text-brand-charcoal transition-colors">{{ $tr("Home") }}</NuxtLink>
        <span>/</span>
        <span class="text-brand-charcoal font-semibold">{{ $tr("Shipping & Delivery") }}</span>
      </nav>
    </div>

    <!-- Main Content Container -->
    <article class="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-12 sm:py-16">
      <div class="border-b border-brand-border pb-8 mb-10">
        <span class="text-[10px] uppercase tracking-[0.25em] text-brand-gold font-semibold block mb-2">
          {{ $tr("Delivery in Pakistan") }}
        </span>
        <h1 class="font-serif text-3xl sm:text-4xl text-brand-charcoal font-normal">
          {{ $tr("Shipping & Delivery Policy") }}
        </h1>
        <p class="text-xs text-brand-muted mt-2">
          {{ $tr("Delivery availability and timing depend on your address.") }}
        </p>
      </div>

      <div class="space-y-10 text-xs sm:text-sm text-brand-charcoal font-light leading-relaxed">
        <!-- 1. Rates & Free Shipping -->
        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center space-x-2 rtl:space-x-reverse">
            <span class="text-brand-gold font-mono text-sm">01.</span>
            <span>{{ $tr("Delivery Rates & Free Shipping") }}</span>
          </h2>
          <p v-if="deliveryStatus === 'pending'" role="status">{{ $tr("Checking delivery coverage…") }}</p>
          <div v-if="delivery" class="space-y-2">
            <p v-if="delivery.free_shipping_at > 0">{{ $tr("Standard delivery is {fee}. Delivery is free when the subtotal before discounts reaches {threshold}.", { fee: formatPrice(delivery.standard_fee), threshold: formatPrice(delivery.free_shipping_at) }) }}</p>
            <p v-else>{{ $tr("See the final delivery charge at checkout.") }}</p>
            <p v-if="delivery.coverage_mode === 'verified_list' && delivery.cities.length">
              <strong>{{ $tr("Supported delivery cities:") }}</strong> {{ delivery.cities.map(city => city.label).join(', ') }}
            </p>
          </div>
          <p v-else-if="deliveryStatus === 'error'">
            {{ $tr("See the final delivery charge at checkout.") }}
            <button type="button" class="underline ms-2" @click="refreshDelivery()">{{ $tr("Try again") }}</button>
          </p>
        </section>

        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center gap-2">
            <span class="text-brand-gold font-mono text-sm">02.</span>{{ $tr("Dispatch & Transit Timelines") }}
          </h2>
          <p>{{ $tr("The store confirms address coverage and the delivery estimate before dispatch.") }}</p>
          <p>{{ $tr("Tailoring timing also depends on receipt of the required sample or fabric and verification of the advance.") }}</p>
        </section>

        <!-- 3. Logistics Partners & Tracking -->
        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center space-x-2 rtl:space-x-reverse">
            <span class="text-brand-gold font-mono text-sm">03.</span>
            <span>{{ $tr("Courier and Order Tracking") }}</span>
          </h2>
          <p>
            {{ $tr("The courier name and tracking number appear after staff have recorded the dispatch details.") }}
          </p>
          <p>
            {{ $tr("Use your order number and private tracking code to view the latest available order status on the") }}
            <NuxtLink to="/track-order" class="text-brand-gold font-semibold underline underline-offset-2">{{ $tr("Track Order page") }}</NuxtLink>.
          </p>
        </section>

        <!-- 4. Payment Methods & Cash on Delivery -->
        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center space-x-2 rtl:space-x-reverse">
            <span class="text-brand-gold font-mono text-sm">04.</span>
            <span>{{ $tr("Cash on Delivery (COD) Rules") }}</span>
          </h2>
          <ul class="list-disc ps-5 space-y-1.5 text-brand-muted">
            <li><strong class="text-brand-charcoal font-medium">{{ $tr("Standard Pret:") }}</strong> {{ $tr("Cash on Delivery is available when shown at checkout and requires order confirmation.") }}</li>
            <li><strong class="text-brand-charcoal font-medium">{{ $tr("Custom Tailored Orders:") }}</strong> {{ $tr("Checkout shows the required advance and available payment options. Cutting begins only once the advance has been verified.") }}</li>
            <li>{{ $tr("Please have exact cash ready at the time of rider arrival to ensure a smooth handover.") }}</li>
          </ul>
        </section>

        <!-- 5. Rider Delivery Protocol -->
        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center space-x-2 rtl:space-x-reverse">
            <span class="text-brand-gold font-mono text-sm">05.</span>
            <span>{{ $tr("Delivery Verification") }}</span>
          </h2>
          <p>
            {{ $tr("Delivery attempts and parcel-opening rules depend on the courier. You can") }} <NuxtLink to="/policies/returns" class="text-brand-gold underline">{{ $tr("submit a request") }}</NuxtLink> {{ $tr("if something is wrong after opening the parcel.") }}
          </p>
        </section>
      </div>
    </article>
  </div>
</template>
