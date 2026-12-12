import { isPlatformBrowser } from '@angular/common';
import {
  DestroyRef,
  Injectable,
  InjectionToken,
  PLATFORM_ID,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import {
  ChatMessage,
  ChatHistoryMessage,
  MeditationScheduleConfirmation,
  MeditationScheduleProposal,
  StoredChatMessage,
} from '../models/chat.models';
import { SAFETY_REDIRECT_DELAY_MS, isSafetyScore } from '../routing/safety-score';
import { ChatApiClient, SchedulingApiError } from './chat-api.client';

/** U.S. Crisis Text Line website. The app sends it no data; the user writes to the hotline. */
export const CRISIS_TEXT_LINE_URL = 'https://www.crisistextline.org/';

/** Sends the user to the crisis line. Replaceable so tests never navigate. */
export const CRISIS_REDIRECT = new InjectionToken<(url: string) => void>('CRISIS_REDIRECT', {
  providedIn: 'root',
  factory: () => (url: string) => {
    window.location.assign(url);
  },
});

const MAX_API_HISTORY_MESSAGES = 8;
const CONNECTION_ERROR_MESSAGE =
  "I couldn't reach the private Meditations service. Your message was not sent to Pinecone. " +
  'Please make sure the local API is running, then try again.';

@Injectable({ providedIn: 'root' })
export class ChatStore {
  private readonly platformId = inject(PLATFORM_ID);
  private readonly api = inject(ChatApiClient);
  private readonly destroyRef = inject(DestroyRef);
  private readonly redirectToCrisisLine = inject(CRISIS_REDIRECT);
  private readonly storageKey = 'meditations.conversation.v3';
  private readonly safetyStorageKey = 'meditations.safety.v1';
  private readonly lockStorageKey = 'meditations.safety.locked.v1';
  private redirectTimer: ReturnType<typeof setTimeout> | undefined;
  private tickTimer: ReturnType<typeof setInterval> | undefined;
  private messageSequence = 0;
  private activeRequest = 0;

  private readonly _messages = signal<readonly ChatMessage[]>(this.restoreMessages());
  readonly messages = this._messages.asReadonly();
  readonly isResponding = signal(false);
  readonly pendingSchedule = signal<MeditationScheduleProposal | null>(null);
  readonly isScheduling = signal(false);
  readonly schedulingError = signal<string | null>(null);
  readonly schedulingRetryable = signal(true);
  readonly messageCount = computed(() => this._messages().length);

  private readonly restoredSafety = this.restoreSafety();
  /** Conversation safety score, 0–5. It outlives the 8-message history window and refreshes. */
  readonly safetyScore = signal(this.restoredSafety.score);
  /** Epoch milliseconds at which the pending crisis redirect fires, or null. */
  readonly redirectAt = signal<number | null>(this.restoredSafety.redirectAt);
  /** Set for the rest of the browser session once the redirect has been sent. */
  readonly locked = signal(this.restoreLocked());
  readonly redirectPending = computed(() => this.redirectAt() !== null);
  private readonly now = signal(Date.now());
  /** Whole seconds left on the crisis card: 5, 4, … 0. */
  readonly secondsRemaining = computed(() => {
    const redirectAt = this.redirectAt();
    return redirectAt === null
      ? 0
      : Math.min(
          SAFETY_REDIRECT_DELAY_MS / 1_000,
          Math.max(0, Math.ceil((redirectAt - this.now()) / 1_000)),
        );
  });
  /** The crisis card or end screen is up; the input and conversation reset stay disabled. */
  readonly safetyBlocked = computed(() => this.redirectPending() || this.locked());

  constructor() {
    effect(() => this.persist(this._messages()));
    effect(() => this.persistSafety(this.safetyScore(), this.redirectAt()));
    this.destroyRef.onDestroy(() => {
      clearTimeout(this.redirectTimer);
      clearInterval(this.tickTimer);
    });
    const pendingRedirect = this.redirectAt();
    if (pendingRedirect !== null) {
      this.scheduleRedirect(pendingRedirect);
    }
  }

  send(content: string): void {
    const question = content.trim();
    if (!question || this.isResponding() || this.isScheduling() || this.safetyBlocked()) {
      return;
    }

    const history = this._messages()
      .slice(-MAX_API_HISTORY_MESSAGES)
      .map((message) => {
        const { author, content: messageContent, route, safetyKind, deferredSafetyTopic } = message;
        return {
          author,
          content: messageContent,
          ...(author === 'marcus' && route ? { route } : {}),
          ...(author === 'marcus' && safetyKind ? { safetyKind } : {}),
          ...(author === 'marcus' && deferredSafetyTopic ? { deferredSafetyTopic } : {}),
          ...(author === 'marcus' && message.safetyConfirmationPending
            ? { safetyConfirmationPending: true }
            : {}),
          ...(author === 'marcus' && message.emotionOffer
            ? { emotionOffer: message.emotionOffer }
            : {}),
          ...(author === 'marcus' && message.safetyCheckIn ? { safetyCheckIn: true } : {}),
        };
      });
    const requestId = ++this.activeRequest;
    this.pendingSchedule.set(null);
    this.schedulingError.set(null);
    this.schedulingRetryable.set(true);
    this._messages.update((messages) => [
      ...messages,
      this.createMessage('user', question, 'read'),
    ]);
    this.isResponding.set(true);
    void this.requestReply(question, history, requestId);
  }

  reset(): void {
    // A new conversation can never skip the crisis card, its countdown, or the end screen.
    if (this.isScheduling() || this.safetyBlocked()) {
      return;
    }
    this.safetyScore.set(0);
    this.activeRequest += 1;
    this.isResponding.set(false);
    this.pendingSchedule.set(null);
    this.isScheduling.set(false);
    this.schedulingError.set(null);
    this.schedulingRetryable.set(true);
    this._messages.set([this.createMessage('marcus', 'What troubles your mind today?')]);
  }

  confirmSchedule(details: Omit<MeditationScheduleConfirmation, 'proposalId'>): void {
    const proposal = this.pendingSchedule();
    if (!proposal || this.isScheduling()) {
      return;
    }
    this.isScheduling.set(true);
    this.schedulingError.set(null);
    void this.requestBooking({ ...details, proposalId: proposal.proposalId });
  }

  cancelSchedule(): void {
    if (!this.isScheduling()) {
      this.pendingSchedule.set(null);
      this.schedulingError.set(null);
      this.schedulingRetryable.set(true);
    }
  }

  private async requestReply(
    question: string,
    history: readonly ChatHistoryMessage[],
    requestId: number,
  ): Promise<void> {
    try {
      const response = await this.api.reply({
        message: question,
        history,
        timezone: this.userTimezone(),
        safetyScore: this.safetyScore(),
      });
      if (requestId !== this.activeRequest) {
        return;
      }
      this._messages.update((messages) => [
        ...messages,
        this.createMessage(
          'marcus',
          response.message,
          undefined,
          new Date(),
          response.route,
          response.safetyKind ?? undefined,
          response.deferredSafetyTopic ?? undefined,
          response.citations,
          response.safetyConfirmationPending,
          response.emotionOffer,
          response.safetyCheckIn,
        ),
      ]);
      this.pendingSchedule.set(response.schedulingProposal);
      this.schedulingRetryable.set(true);
      this.safetyScore.set(response.safetyScore);
      if (response.safetyRedirect) {
        this.beginRedirect();
      }
    } catch {
      if (requestId !== this.activeRequest) {
        return;
      }
      this._messages.update((messages) => [
        ...messages,
        this.createMessage('marcus', CONNECTION_ERROR_MESSAGE),
      ]);
    } finally {
      if (requestId === this.activeRequest) {
        this.isResponding.set(false);
      }
    }
  }

  private beginRedirect(): void {
    if (this.redirectAt() !== null || this.locked()) {
      return;
    }
    const redirectAt = Date.now() + SAFETY_REDIRECT_DELAY_MS;
    this.redirectAt.set(redirectAt);
    this.scheduleRedirect(redirectAt);
  }

  private scheduleRedirect(redirectAt: number): void {
    clearTimeout(this.redirectTimer);
    clearInterval(this.tickTimer);
    this.now.set(Date.now());
    this.tickTimer = setInterval(() => this.now.set(Date.now()), 250);
    this.redirectTimer = setTimeout(
      () => this.completeRedirect(),
      Math.max(0, redirectAt - Date.now()),
    );
  }

  private completeRedirect(): void {
    if (this.redirectAt() === null) {
      return;
    }
    // Clear first so the redirect happens only once, and lock the rest of this session.
    clearInterval(this.tickTimer);
    this.redirectAt.set(null);
    this.locked.set(true);
    this.persistLocked();
    this.redirectToCrisisLine(CRISIS_TEXT_LINE_URL);
  }

  private async requestBooking(request: MeditationScheduleConfirmation): Promise<void> {
    try {
      const response = await this.api.schedule(request);
      this.pendingSchedule.set(null);
      this._messages.update((messages) => [
        ...messages,
        this.createMessage('marcus', response.message, undefined, new Date(), 'SCHEDULE'),
      ]);
    } catch (error) {
      this.schedulingError.set(
        error instanceof Error ? error.message : 'The calendar service could not book that time.',
      );
      this.schedulingRetryable.set(error instanceof SchedulingApiError ? error.retryable : true);
    } finally {
      this.isScheduling.set(false);
    }
  }

  private createMessage(
    author: ChatMessage['author'],
    content: string,
    status?: ChatMessage['status'],
    createdAt = new Date(),
    route?: ChatMessage['route'],
    safetyKind?: ChatMessage['safetyKind'],
    deferredSafetyTopic?: ChatMessage['deferredSafetyTopic'],
    citations?: ChatMessage['citations'],
    safetyConfirmationPending?: boolean,
    emotionOffer?: ChatMessage['emotionOffer'],
    safetyCheckIn?: boolean,
  ): ChatMessage {
    return {
      id: `${createdAt.getTime()}-${this.messageSequence++}`,
      author,
      content,
      createdAt,
      status,
      ...(route ? { route } : {}),
      ...(safetyKind ? { safetyKind } : {}),
      ...(deferredSafetyTopic ? { deferredSafetyTopic } : {}),
      ...(citations?.length ? { citations } : {}),
      ...(safetyConfirmationPending ? { safetyConfirmationPending } : {}),
      ...(emotionOffer ? { emotionOffer } : {}),
      ...(safetyCheckIn ? { safetyCheckIn } : {}),
    };
  }

  private restoreMessages(): readonly ChatMessage[] {
    if (!isPlatformBrowser(this.platformId)) {
      return this.seedMessages();
    }

    try {
      const stored = localStorage.getItem(this.storageKey);
      if (!stored) {
        return this.seedMessages();
      }

      const messages = JSON.parse(stored) as StoredChatMessage[];
      return messages.map((message) => ({
        ...message,
        createdAt: new Date(message.createdAt),
      }));
    } catch {
      localStorage.removeItem(this.storageKey);
      return this.seedMessages();
    }
  }

  private seedMessages(): readonly ChatMessage[] {
    return [this.createMessage('marcus', 'What troubles your mind today?')];
  }

  private userTimezone(): string {
    if (!isPlatformBrowser(this.platformId)) {
      return 'UTC';
    }
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  }

  private restoreSafety(): { score: number; redirectAt: number | null } {
    if (!isPlatformBrowser(this.platformId)) {
      return { score: 0, redirectAt: null };
    }
    try {
      const parsed = JSON.parse(localStorage.getItem(this.safetyStorageKey) ?? 'null') as {
        score?: unknown;
        redirectAt?: unknown;
      } | null;
      return {
        score: isSafetyScore(parsed?.score) ? parsed.score : 0,
        redirectAt:
          typeof parsed?.redirectAt === 'number' && Number.isFinite(parsed.redirectAt)
            ? parsed.redirectAt
            : null,
      };
    } catch {
      return { score: 0, redirectAt: null };
    }
  }

  private restoreLocked(): boolean {
    if (!isPlatformBrowser(this.platformId)) {
      return false;
    }
    try {
      return sessionStorage.getItem(this.lockStorageKey) === '1';
    } catch {
      return false;
    }
  }

  private persistLocked(): void {
    if (isPlatformBrowser(this.platformId)) {
      try {
        sessionStorage.setItem(this.lockStorageKey, '1');
      } catch {
        // The in-memory lock still applies for this page.
      }
    }
  }

  private persistSafety(score: number, redirectAt: number | null): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.safetyStorageKey, JSON.stringify({ score, redirectAt }));
    }
  }

  private persist(messages: readonly ChatMessage[]): void {
    if (isPlatformBrowser(this.platformId)) {
      localStorage.setItem(this.storageKey, JSON.stringify(messages));
    }
  }
}
