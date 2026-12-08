import type { LiveNotice } from '@aisf/app/api-schemas/live-notice-schemas.js';

export type LiveView =
  | { kind: 'board'; projectId: string }
  | { kind: 'ticket'; projectId: string; ticketNumber: number; closed: boolean }
  | { kind: 'run'; projectId: string; ticketNumber: number }
  | { kind: 'app-session'; projectId: string }
  | { kind: 'findings'; projectId: string; ticketNumber?: number }
  | { kind: 'needs-you'; projectId: string }
  | { kind: 'projects' }
  | { kind: 'skills' }
  | { kind: 'usage' };

export function noticeConcernsView(notice: LiveNotice, view: LiveView): boolean {
  if (notice.event === 'skills.status-changed')
    return view.kind === 'skills' || view.kind === 'run';
  if (view.kind === 'projects') return notice.event === 'project.checkout-refreshed';
  if (view.kind === 'usage') return notice.event === 'usage.changed';
  if (view.kind === 'skills' || notice.projectId !== view.projectId) return false;

  switch (notice.event) {
    case 'watch.updated':
      if (notice.changed === false) return false;
      return (
        view.kind === 'board' ||
        view.kind === 'needs-you' ||
        view.kind === 'run' ||
        (view.kind === 'ticket' && !view.closed)
      );
    case 'ticket.status-written':
      return (
        view.kind === 'board' ||
        view.kind === 'needs-you' ||
        (isTicketScoped(view) && sameTicket(notice, view))
      );
    case 'run.finished':
      return (
        view.kind === 'board' ||
        view.kind === 'needs-you' ||
        isTicketlessAppSession(notice, view) ||
        (isTicketScoped(view) && sameTicket(notice, view))
      );
    case 'run.started':
      return (
        view.kind === 'board' ||
        isTicketlessAppSession(notice, view) ||
        (isTicketScoped(view) && sameTicket(notice, view))
      );
    case 'run.waiting':
    case 'run.wait-cleared':
      return (
        view.kind === 'needs-you' ||
        isTicketlessAppSession(notice, view) ||
        (isTicketScoped(view) && sameTicket(notice, view))
      );
    case 'finding.changed':
      return (
        view.kind === 'findings' && (view.ticketNumber === undefined || sameTicket(notice, view))
      );
    case 'artifact.published':
    case 'snapshot.changed':
    case 'ticket.closed':
    case 'project.added':
    case 'project.checkout-refreshed':
    case 'usage.window-observed':
    case 'usage.changed':
      return false;
  }
}

function isTicketScoped(view: LiveView): boolean {
  return view.kind === 'ticket' || view.kind === 'run';
}

function isTicketlessAppSession(notice: LiveNotice, view: LiveView): boolean {
  return view.kind === 'app-session' && notice.ticketNumber === undefined;
}

function sameTicket(notice: LiveNotice, view: LiveView & { ticketNumber?: number }): boolean {
  return notice.ticketNumber === view.ticketNumber;
}
