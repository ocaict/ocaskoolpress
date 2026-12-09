/**
 * Shared state for the setup forms.
 *
 * Lives outside `actions.ts` because a `'use server'` module only re-exports
 * async functions — a constant imported from there is `undefined` on the
 * client.
 */
export type SetupState = {
  errors: Record<string, string>
  /** Form-level message, for things that belong to no single field. */
  message?: string
  /** Form-level success detail, e.g. how many rows an action wrote. */
  successMessage?: string
  ok?: boolean
  /** Incremented on each success so the form knows to clear itself. */
  done: number
  /** Redirect URL from payment initialization (for parent checkout). */
  authorizationUrl?: string
  /** Access code from payment initialization (for parent checkout). */
  accessCode?: string
  /** Payment reference from initialization (for parent checkout). */
  reference?: string
}

export const initialSetupState: SetupState = { errors: {}, done: 0 }
