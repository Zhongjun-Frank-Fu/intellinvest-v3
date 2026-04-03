import React from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  spring,
  interpolate,
} from 'remotion';

export const IntroSlide: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Logo scale-in
  const logoScale = spring({
    frame,
    fps,
    config: { damping: 12, stiffness: 80 },
    from: 0,
    to: 1,
  });

  // Title fade-in
  const titleOpacity = interpolate(frame, [15, 35], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });
  const titleY = spring({
    frame: frame - 15,
    fps,
    config: { damping: 15, stiffness: 60 },
    from: 30,
    to: 0,
  });

  // Subtitle
  const subtitleOpacity = interpolate(frame, [30, 50], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Version badge
  const badgeOpacity = interpolate(frame, [45, 60], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Fade out
  const fadeOut = interpolate(
    frame,
    [durationInFrames - 20, durationInFrames],
    [1, 0],
    { extrapolateLeft: 'clamp' }
  );

  // Glow pulse
  const glowOpacity = interpolate(
    frame,
    [0, 30, 60, 90],
    [0, 0.3, 0.6, 0.3],
    { extrapolateRight: 'clamp' }
  );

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
        opacity: fadeOut,
        position: 'relative',
      }}
    >
      {/* Background glow */}
      <div
        style={{
          position: 'absolute',
          width: 400,
          height: 400,
          borderRadius: '50%',
          background: 'radial-gradient(circle, rgba(59,130,246,0.15) 0%, transparent 70%)',
          opacity: glowOpacity,
          filter: 'blur(40px)',
        }}
      />

      {/* Logo */}
      <div
        style={{
          fontSize: 64,
          fontWeight: 800,
          color: '#ffffff',
          fontFamily: 'Inter, system-ui, sans-serif',
          transform: `scale(${logoScale})`,
          letterSpacing: -2,
        }}
      >
        IntelliInvest
      </div>

      {/* AI Advisor badge */}
      <div
        style={{
          fontSize: 16,
          fontWeight: 600,
          color: '#22c55e',
          fontFamily: 'Inter, system-ui, sans-serif',
          letterSpacing: 4,
          textTransform: 'uppercase',
          marginTop: 8,
          opacity: titleOpacity,
          transform: `translateY(${titleY}px)`,
        }}
      >
        AI ADVISOR
      </div>

      {/* Subtitle */}
      <div
        style={{
          fontSize: 22,
          fontWeight: 400,
          color: 'rgba(148, 163, 184, 0.8)',
          fontFamily: 'Inter, system-ui, sans-serif',
          marginTop: 32,
          opacity: subtitleOpacity,
        }}
      >
        Product Demo Walkthrough
      </div>

      {/* Version badge */}
      <div
        style={{
          marginTop: 24,
          padding: '8px 20px',
          borderRadius: 20,
          border: '1px solid rgba(59,130,246,0.3)',
          backgroundColor: 'rgba(59,130,246,0.08)',
          fontSize: 14,
          fontWeight: 500,
          color: '#60a5fa',
          fontFamily: 'Inter, system-ui, sans-serif',
          opacity: badgeOpacity,
        }}
      >
        v1.1 Demo · March 2026
      </div>
    </div>
  );
};
