export const asciiDigits = (text: string) =>
  text.replace(/[٠-٩۰-۹]/g, digit => String(digit.charCodeAt(0) & 15))

export const formatPakistanDeadline = (value?: string | null) => {
  if (!value) return ''
  const deadline = new Date(value)
  return Number.isFinite(deadline.getTime())
    ? new Intl.DateTimeFormat('en-PK', {
        dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi',
      }).format(deadline)
    : ''
}

export const pendingCodDeadlineCopy = 'If your COD order is not confirmed by {deadline} (Pakistan time), it expires and the reserved stock is released.'
export const expiredCodCopy = 'This COD order expired because confirmation was not received in time.'
