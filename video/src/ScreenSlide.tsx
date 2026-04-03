import React from 'react';
import {
  useCurrentFrame,
  useVideoConfig,
  spring,
  interpolate,
  Img,
  staticFile,
} from 'remotion';
import type { ScreenInfo } from './screens';

export const ScreenSlide: React.FC<{
  screen: ScreenInfo;
  isFirst?: boolean;
  isLast?: boolean;
}> = ({ screen, isFirst, isLast }) => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  // Fade in
  const fadeIn = interpolate(frame, [0, 20], [0, 1], {
    extrapolateRight: 'clamp',
  });

  // Fade out (last 15 frames)
  const fadeOut = isLast
    ? interpolate(
        frame,
        [durationInFrames - 30, durationInFrames],
        [1, 0],
        { extrapolateLeft: 'clamp' }
      )
    : 1;

  // Subtle zoom effect
  const scale = spring({
    frame,
    fps,
    config: { damping: 100, stiffness: 10, mass: 1 },
    from: 1.02,
    to: 1.0,
  });

  // Title slide up
  const titleY = spring({
    frame: frame - 5,
    fps,
    config: { damping: 20, stiffness: 80 },
    from: 40,
    to: 0,
  });

  const titleOpacity = interpolate(frame, [5, 25], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Subtitle fade in
  const subtitleOpacity = interpolate(frame, [20, 40], [0, 1], {
    extrapolateRight: 'clamp',
    extrapolateLeft: 'clamp',
  });

  // Progress indicator
  const progressWidth = interpolate(
    frame,
    [0, durationInFrames],
    [0, 100],
    { extrapolateRight: 'clamp' }
  );

  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        backgroundColor: '#0a0f1e',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        opacity: fadeIn * fadeOut,
        position: 'relative',
        overflow: 'hidden',
      }}
    >
      {/* Screenshot */}
      <div
        style={{
          width: '92%',
          height: '78%',
          borderRadius: 16,
          overflow: 'hidden',
          boxShadow: '0 20px 60px rgba(0,0,0,0.5), 0 0 40px rgba(59,130,246,0.1)',
          transform: `scale(${scale})`,
          border: '1px solid rgba(255,255,255,0.08)',
        }}
      >
        <Img
          src={staticFile(screen.imagePath)}
          style={{
            width: '100%',
            height: '100%',
            objectFit: 'cover',
          }}
        />
      </div>

      {/* Title overlay at bottom */}
      <div
        style={{
          position: 'absolute',
          bottom: 40,
          left: 0,
          right: 0,
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 6,
        }}
      >
        <div
          style={{
            fontSize: 32,
            fontWeight: 700,
            color: '#ffffff',
            fontFamily: 'Inter, system-ui, sans-serif',
            opacity: titleOpacity,
            transform: `translateY(${titleY}px)`,
            textShadow: '0 2px 20px rgba(0,0,0,0.8)',
          }}
        >
          {screen.title}
        </div>
        <div
          style={{
            fontSize: 18,
            fontWeight: 400,
            color: 'rgba(148, 163, 184, 0.9)',
            fontFamily: 'Inter, system-ui, sans-serif',
            opacity: subtitleOpacity,
            textShadow: '0 2px 10px rgba(0,0,0,0.8)',
          }}
        >
          {screen.subtitle}
        </div>
      </div>

      {/* Screen counter top-right */}
      <div
        style={{
          position: 'absolute',
          top: 24,
          right: 32,
          fontSize: 14,
          fontWeight: 500,
          color: 'rgba(148, 163, 184, 0.6)',
          fontFamily: 'Inter, system-ui, sans-serif',
          opacity: titleOpacity,
        }}
      >
        {screen.id} / 14
      </div>

      {/* Progress bar bottom */}
      <div
        style={{
          position: 'absolute',
          bottom: 0,
          left: 0,
          right: 0,
          height: 3,
          backgroundColor: 'rgba(255,255,255,0.05)',
        }}
      >
        <div
          style={{
            width: `${progressWidth}%`,
            height: '100%',
            background: 'linear-gradient(90deg, #3b82f6, #06b6d4)',
            borderRadius: 2,
          }}
        />
      </div>
    </div>
  );
};
