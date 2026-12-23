import {
  EMAIL_VERIFICATION_CONTRACT,
  interpretResendResult,
  interpretVerifyResult,
  type ResendState,
  type VerificationRequest,
  type VerificationState,
} from '~/utils/email-verification'

/**
 * Thin API wrapper around the contract in utils/email-verification.ts —
 * the single place endpoint shapes live, so matching the finished
 * backend contract is a one-file change.
 */
export function useEmailVerification() {
  const apiFetch = useStorefrontApi()

  async function verify(request: VerificationRequest): Promise<VerificationState> {
    if (request.kind === 'missing') return 'invalid-link'
    try {
      const body = request.kind === 'signed'
        ? await apiFetch(EMAIL_VERIFICATION_CONTRACT.verifyPath(request.id, request.hash), {
            query: request.query,
          })
        : await apiFetch(EMAIL_VERIFICATION_CONTRACT.verifyTokenPath, {
            method: 'POST',
            body: { token: request.token },
          })
      return interpretVerifyResult({ ok: true, body })
    } catch (error) {
      return interpretVerifyResult({ ok: false, error })
    }
  }

  async function resend(): Promise<ResendState> {
    try {
      await apiFetch(EMAIL_VERIFICATION_CONTRACT.resendPath, { method: 'POST' })
      return interpretResendResult({ ok: true })
    } catch (error) {
      return interpretResendResult({ ok: false, error })
    }
  }

  return { verify, resend }
}
