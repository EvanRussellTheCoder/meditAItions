import type {
  ConversationRoute,
  DeferredSafetyTopic,
  RoutingReason,
  SafetyKind,
} from '../routing/types';
import type { Emotion } from '../routing/emotion-offer';

export type MessageAuthor = 'marcus' | 'user';
export type DeliveryStatus = 'sent' | 'read';

export interface ChatCitation {
  readonly canonicalRef: string;
  readonly quote: string;
  readonly sourceUrl: string;
}

export interface MeditationScheduleProposal {
  readonly proposalId: string;
  readonly suggestedDate: string;
  readonly suggestedTime: string;
  readonly timezone: string;
  readonly durationMinutes: number;
}

export interface MeditationScheduleConfirmation {
  readonly proposalId: string;
  readonly date: string;
  readonly time: string;
  readonly timezone: string;
  readonly attendeeName: string;
  readonly attendeeEmail: string;
}

export interface MeditationBookingResponse {
  readonly success: true;
  readonly bookingUid: string;
  readonly date: string;
  readonly time: string;
  readonly timezone: string;
  readonly startUtc: string;
  readonly durationMinutes: number;
  readonly message: string;
}

export interface ChatMessage {
  readonly id: string;
  readonly author: MessageAuthor;
  readonly content: string;
  readonly createdAt: Date;
  readonly status?: DeliveryStatus;
  readonly route?: ConversationRoute;
  readonly safetyKind?: SafetyKind;
  readonly deferredSafetyTopic?: DeferredSafetyTopic;
  readonly safetyConfirmationPending?: boolean;
  /** The feeling Marcus offered to look at in this message; kept so a refresh keeps the offer. */
  readonly emotionOffer?: Emotion;
  /** True when this message ended with the “are you in a safe place?” question. */
  readonly safetyCheckIn?: boolean;
  readonly citations?: readonly ChatCitation[];
}

export interface StoredChatMessage extends Omit<ChatMessage, 'createdAt'> {
  readonly createdAt: string;
}

export interface ChatHistoryMessage {
  readonly author: MessageAuthor;
  readonly content: string;
  readonly route?: ConversationRoute;
  readonly safetyKind?: SafetyKind;
  readonly deferredSafetyTopic?: DeferredSafetyTopic;
  readonly safetyConfirmationPending?: boolean;
  readonly emotionOffer?: Emotion;
  readonly safetyCheckIn?: boolean;
}

export interface ChatApiRequest {
  readonly message: string;
  readonly history: readonly ChatHistoryMessage[];
  readonly timezone: string;
  /** The conversation safety score (0–5) the browser last stored. Omitted means 0. */
  readonly safetyScore?: number;
}

export interface ChatApiResponse {
  readonly route: ConversationRoute;
  readonly reason: RoutingReason;
  readonly safetyKind: SafetyKind | null;
  readonly deferredSafetyTopic: DeferredSafetyTopic | null;
  readonly safetyConfirmationPending: boolean;
  /** The updated conversation safety score (0–5); already reset to 1 when redirecting. */
  readonly safetyScore: number;
  /** True when the app must show the crisis card, then redirect to the Crisis Text Line. */
  readonly safetyRedirect: boolean;
  /** Set only at safety score 2 or 3: the feeling Marcus offers to look at. */
  readonly emotionOffer?: Emotion;
  /** Set only when the user accepted an offer and this message is the reflection on it. */
  readonly emotionReflection?: Emotion;
  /** Set when a Meditations reply at score 2 or 3 ends with the safe-place question. */
  readonly safetyCheckIn?: boolean;
  readonly message: string;
  readonly citations: readonly ChatCitation[];
  readonly schedulingProposal: MeditationScheduleProposal | null;
}
