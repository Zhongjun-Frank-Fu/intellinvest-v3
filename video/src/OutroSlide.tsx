import React from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  spring,
  interpolate,
} from 'remotion';

export const OutroSlide: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const titleScale = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 60 },
    from: 0.8,
    to: 1,
  });

  const titleOpacity = interpolate(frame, [0, 20], [0, 1], {
    extrapolateRight: 'clamp',
  });

  const subtitleOpacity = interpolate(frame, [20, 40], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  const ctaOpacity = interpolate(frame, [40, 60], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        background: 'radial-gradient(ellipse at center, #0f172a 0%, #020617 70%)',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        position: 'relative',
      }}
    >
      <div
        style={{
          position: 'absolute',
          width: 500,
          height: 500,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(34,197,94,0.1) 0%, transparent 70%)',
          filter: 'blur(60px)',
        }}
      />

      <div
        style={{
          fontSize: 48,
          fontWeight: 800,
          color: '#ffffff',
          fontFamily: 'Inter, system-ui, sans-serif',
          opacity: titleOpacity,
          transform: `scale(${titleScale})`,
          textAlign: 'center',
        }}
      >
        Ready to Invest Smarter?
      </div>

      <div
        style={{
          fontSize: 20,
          fontWeight: 400,
          color: 'rgba(148, 163, 184, 0.8)',
          fontFamily: 'Inter, system-ui, sans-serif',
          marginTop: 20,
          opacity: subtitleOpacity,
          textAlign: 'center',
        }}
      >
        AI-generated strategies tailored to your goals
      </div>

      <div
        style={{
          marginTop: 40,
          padding: '14px 36px',
          borderRadius: 12,
          background: 'linear-gradient(135deg, #3b82f6, #06b6d4)',
          fontSize: 18,
          fontWeight: 600,
          color: '#ffffff',
          fontFamily: 'Inter, system-ui, sans-serif',
          opacity: ctaOpacity,
          boxShadow: '0 8px 30px rgba(59,130,246,0.3)',
        }}
      >
        Get Started Free
      </div>

      <div
        style={{
          position: 'absolute',
          bottom: 40,
          fontSize: 14,
          color: 'rgba(148, 163, 184, 0.4)',
          fontFamily: 'Inter, system-ui, sans-serif',
          opacity: ctaOpacity,
        }}
      >
        IntelliInvest © 2026 · AI-Driven Investment Advisory
      </div>
    </div>
  );
};
