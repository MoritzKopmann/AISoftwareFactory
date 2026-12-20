import { describe, expect, it } from 'vitest';
import { rankDueTickets } from './rank-due-tickets.js';

describe('rankDueTickets', () => {
  it('should put ready tickets before plan tickets', () => {
    const ranked = rankDueTickets([
      { number: 11, status: 'plan', types: [], stuck: false, closingPullRequests: [] },
      { number: 12, status: 'ready', types: [], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([12, 11]);
  });

  it('should drop tickets that are neither ready nor plan', () => {
    const ranked = rankDueTickets([
      { number: 10, status: 'backlog', types: [], stuck: false, closingPullRequests: [] },
      { number: 14, status: 'idea', types: [], stuck: false, closingPullRequests: [] },
      { number: 7, status: 'ready', types: [], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([7]);
  });

  it('should put in-review tickets before ready and plan tickets', () => {
    const ranked = rankDueTickets([
      { number: 11, status: 'plan', types: [], stuck: false, closingPullRequests: [] },
      { number: 12, status: 'ready', types: [], stuck: false, closingPullRequests: [] },
      { number: 13, status: 'in-review', types: [], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([13, 12, 11]);
  });

  it('should keep a ui idea and drop a plain idea', () => {
    const ranked = rankDueTickets([
      { number: 20, status: 'idea', types: [], stuck: false, closingPullRequests: [] },
      { number: 21, status: 'idea', types: ['ui'], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([21]);
  });

  it('should keep a bug idea and a ui idea and drop a plain idea', () => {
    const ranked = rankDueTickets([
      { number: 20, status: 'idea', types: [], stuck: false, closingPullRequests: [] },
      { number: 21, status: 'idea', types: ['ui'], stuck: false, closingPullRequests: [] },
      { number: 22, status: 'idea', types: ['bug'], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([21, 22]);
  });

  it('should put a bug idea after plan tickets', () => {
    const ranked = rankDueTickets([
      { number: 22, status: 'idea', types: ['bug'], stuck: false, closingPullRequests: [] },
      { number: 11, status: 'plan', types: [], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([11, 22]);
  });

  it('should put a ui idea after plan tickets', () => {
    const ranked = rankDueTickets([
      { number: 21, status: 'idea', types: ['ui'], stuck: false, closingPullRequests: [] },
      { number: 11, status: 'plan', types: [], stuck: false, closingPullRequests: [] },
    ]);

    expect(ranked.map(({ number }) => number)).toEqual([11, 21]);
  });
});
