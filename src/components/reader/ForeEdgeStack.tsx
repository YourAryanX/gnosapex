import React from 'react';

interface ForeEdgeStackProps {
  progressRatio: number; // 0 to 1
}

/**
 * Physical book metaphor: visual layered page edges along the left and right margins.
 * Left stack thickens as pages are turned; right stack thins—restoring peripheral
 * spatial progress cues without distracting percentages.
 */
export const ForeEdgeStack: React.FC<ForeEdgeStackProps> = ({ progressRatio }) => {
  const clamped = Math.max(0, Math.min(1, progressRatio));
  const leftLayers = Math.round(clamped * 6);
  const rightLayers = Math.max(0, 6 - leftLayers);

  return (
    <>
      {/* Left turned-page stack */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-6 left-0 z-10 flex items-stretch"
      >
        {Array.from({ length: leftLayers }).map((_, i) => (
          <div
            key={i}
            className="h-full w-[2px] border-r"
            style={{
              backgroundColor: 'var(--paper-surface-alt)',
              borderColor: 'var(--paper-border)',
              opacity: 0.45 + i * 0.08,
            }}
          />
        ))}
      </div>

      {/* Right remaining-page stack */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-y-6 right-0 z-10 flex items-stretch"
      >
        {Array.from({ length: rightLayers }).map((_, i) => (
          <div
            key={i}
            className="h-full w-[2px] border-l"
            style={{
              backgroundColor: 'var(--paper-surface-alt)',
              borderColor: 'var(--paper-border)',
              opacity: 0.85 - i * 0.08,
            }}
          />
        ))}
      </div>
    </>
  );
};
