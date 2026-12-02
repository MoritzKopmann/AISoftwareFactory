export type ActiveWait = {
  readonly ticketNumber: number | null;
  readonly kind: 'round' | 'question' | 'permission';
  readonly since: string;
};
