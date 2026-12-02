export type ActiveWaitDto = {
  readonly ticketNumber: number | null;
  readonly kind: 'round' | 'question' | 'permission';
  readonly since: string;
};
