import React from 'react';
import type { OrderStatus, Side } from '../../types/exchange';

export const StatusBadge: React.FC<{ status: OrderStatus | string }> = ({ status }) => {
  const norm = status.toUpperCase();
  if (norm === 'FILLED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-bull-container text-on-bull-container border border-bull/40 font-mono text-mono-xs uppercase">
        FILLED
      </span>
    );
  }
  if (norm === 'PARTIALLY_FILLED' || norm === 'PARTIALLY FILLED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-amber-container text-on-amber-container border border-amber/40 font-mono text-mono-xs uppercase">
        PARTIALLY FILLED
      </span>
    );
  }
  if (norm === 'CANCELLED') {
    return (
      <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-surface-elevated text-on-surface-variant border border-border-subtle font-mono text-mono-xs uppercase">
        CANCELLED
      </span>
    );
  }
  return (
    <span className="inline-flex items-center px-2 py-0.5 rounded-sm bg-primary-container text-on-primary-container border border-primary/40 font-mono text-mono-xs uppercase">
      {norm === 'WORKING' ? 'WORKING' : 'OPEN'}
    </span>
  );
};

export const SideBadge: React.FC<{ side: Side | string }> = ({ side }) => {
  const isBuy = side.toUpperCase() === 'BUY';
  return (
    <span
      className={
        isBuy
          ? 'inline-flex items-center px-2 py-0.5 rounded-sm bg-bull-container text-on-bull-container border border-bull/30 font-mono text-mono-xs uppercase'
          : 'inline-flex items-center px-2 py-0.5 rounded-sm bg-bear-container text-on-bear-container border border-bear/30 font-mono text-mono-xs uppercase'
      }
    >
      {isBuy ? 'BUY' : 'SELL'}
    </span>
  );
};
