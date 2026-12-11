/**
 * Notification providers barrel — Phase 11.
 */
export type { Notifier, NotifierSendArgs } from '@/lib/notifier'
export { NotifierBase, FakeNotifier } from '@/lib/notifier'
export { ResendProvider } from './resend'
export { WhatsAppProvider } from './whatsapp'
export { CompositeNotifier } from './composite'
