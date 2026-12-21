/** Public support contacts. Locked launch values are the defaults; deployment env may override them. */
const DEFAULT_EMAIL = 'kamalshehzad857766@gmail.com'
const DEFAULT_WHATSAPP = '+92 329 4281571'
const DEFAULT_INSTAGRAM = 'https://www.instagram.com/kfabrics.pk'
export const useStoreContact = () => {
  const config = useRuntimeConfig()
  const email = computed(() => {
    const value = String(config.public.supportEmail || '').trim() || DEFAULT_EMAIL
    return /^[a-z0-9.!_+%-]+@[a-z0-9.-]+\.[a-z]{2,}$/i.test(value) ? value : DEFAULT_EMAIL
  })
  const emailHref = computed(() => (email.value ? `mailto:${email.value}` : null))
  const whatsappNumber = computed(() => {
    const value = String(config.public.supportWhatsapp || '').trim() || DEFAULT_WHATSAPP
    const digits = (/^\+?[\d ().-]+$/.test(value) ? value : DEFAULT_WHATSAPP).replace(/\D/g, '')
    return /^[1-9]\d{7,14}$/.test(digits) ? digits : DEFAULT_WHATSAPP.replace(/\D/g, '')
  })

  function whatsapp(message?: string): string | null {
    if (!whatsappNumber.value) return null
    const base = `https://wa.me/${whatsappNumber.value}`
    return message ? `${base}?text=${encodeURIComponent(message)}` : base
  }

  const instagram = computed(() => {
    const value = String((config.public as Record<string, unknown>).instagramUrl || '').trim()
    return value.startsWith('https://www.instagram.com/') ? value : DEFAULT_INSTAGRAM
  })
  const supportHours = 'Monday – Saturday, 10:00 AM – 8:00 PM PKT'

  return { email, emailHref, whatsappNumber, whatsapp, instagram, supportHours }
}
