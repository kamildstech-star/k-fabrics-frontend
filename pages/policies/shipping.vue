<script setup lang="ts">
import { formatPrice } from '~/utils/checkout'

const { delivery, deliveryStatus, refreshDelivery } = useDeliveryCoverage()

useSeoMeta({
  title: 'Shipping & Delivery Policy | K. Fabrics Pakistan',
  description: 'Check delivery coverage, shipping fees and private order tracking for K. Fabrics.',
  ogTitle: 'Shipping & Delivery Policy | K. Fabrics',
  ogDescription: 'Check K. Fabrics delivery coverage, shipping fees and order tracking.',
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
          {{ $tr("We dispatch orders from Faisalabad and currently deliver to selected major cities in Pakistan. Delivery availability for your city is confirmed at checkout.") }}
        </p>
      </div>

      <div class="space-y-10 text-xs sm:text-sm text-brand-charcoal font-light leading-relaxed">
        <!-- 1. Rates -->
        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center space-x-2 rtl:space-x-reverse">
            <span class="text-brand-gold font-mono text-sm">01.</span>
            <span>{{ $tr("Delivery Charges") }}</span>
          </h2>
          <p v-if="deliveryStatus === 'pending'" role="status">{{ $tr("Checking delivery coverage…") }}</p>
          <div v-if="delivery" class="space-y-2">
            <p>{{ $tr("Delivery is a flat {fee} on every order.", { fee: formatPrice(delivery.standard_fee) }) }}</p>
            <p v-if="delivery.coverage_mode === 'verified_list' && delivery.cities.length">
              <strong>{{ $tr("Supported delivery cities:") }}</strong> {{ delivery.cities.map(city => city.label).join(', ') }}
            </p>
          </div>
          <p v-else-if="deliveryStatus === 'error'">
            {{ $tr("Delivery is a flat Rs. 300 on every order.") }}
            <button type="button" class="underline ms-2" @click="refreshDelivery()">{{ $tr("Try again") }}</button>
          </p>
        </section>

        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center gap-2">
            <span class="text-brand-gold font-mono text-sm">02.</span>{{ $tr("Dispatch & Transit Timelines") }}
          </h2>
          <p>{{ $tr("Ready-to-wear orders are dispatched in 1–3 working days. Delivery takes 2–5 days after dispatch. Delivery times are estimates and may vary due to courier delays, public holidays, or weather conditions.") }}</p>
          <p>{{ $tr("Custom fit stitching takes 7–10 working days after your advance payment is verified. Your order is then dispatched, and normal delivery time applies.") }}</p>
        </section>

        <!-- 3. Logistics Partners & Tracking -->
        <section class="space-y-3">
          <h2 class="font-serif text-lg sm:text-xl font-semibold text-brand-charcoal flex items-center space-x-2 rtl:space-x-reverse">
            <span class="text-brand-gold font-mono text-sm">03.</span>
            <span>{{ $tr("Courier and Order Tracking") }}</span>
          </h2>
          <p>
            {{ $tr("We will share your tracking details once your order is dispatched.") }}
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
            <li><strong class="text-brand-charcoal font-medium">{{ $tr("Ready-to-wear:") }}</strong> {{ $tr("Pay the full amount in cash when your order is delivered (Cash on Delivery).") }}</li>
            <li><strong class="text-brand-charcoal font-medium">{{ $tr("Custom fit:") }}</strong> {{ $tr("Pay a 30% advance to the JazzCash, Easypaisa, or bank account details shown at checkout, submit your payment screenshot and transaction ID, and we verify the payment before stitching starts. Pay the remaining 70% in cash on delivery.") }}</li>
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
