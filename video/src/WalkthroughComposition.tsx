import React from 'react';
import { Sequence, AbsoluteFill } from 'remotion';
import { ScreenSlide } from './ScreenSlide';
import { IntroSlide } from './IntroSlide';
import { OutroSlide } from './OutroSlide';
import { screens, TRANSITION_FRAMES } from './screens';

const INTRO_DURATION = 100; // ~3.3s
const OUTRO_DURATION = 120; // 4s

export const WalkthroughComposition: React.FC = () => {
  let currentFrame = 0;

  return (
    <AbsoluteFill style={{ backgroundColor: '#020617' }}>
      {/* Intro */}
      <Sequence from={currentFrame} durationInFrames={INTRO_DURATION}>
        <IntroSlide />
      </Sequence>

      {(() => {
        currentFrame += INTRO_DURATION - TRANSITION_FRAMES;
        return null;
      })()}

      {/* Screen slides */}
      {screens.map((screen, index) => {
        const from = currentFrame;
        const duration = screen.durationInFrames;

        currentFrame += duration - TRANSITION_FRAMES;

        return (
          <Sequence
            key={screen.id}
            from={from}
            durationInFrames={duration}
          >
            <ScreenSlide
              screen={screen}
              isFirst={index === 0}
              isLast={index === screens.length - 1}
            />
          </Sequence>
        );
      })}

      {/* Outro */}
      {(() => {
        currentFrame += TRANSITION_FRAMES;
        return (
          <Sequence from={currentFrame} durationInFrames={OUTRO_DURATION}>
            <OutroSlide />
          </Sequence>
        );
      })()}
    </AbsoluteFill>
  );
};

// Calculate total duration for registration
export function getTotalDuration() {
  let total = INTRO_DURATION;
  for (const s of screens) {
    total += s.durationInFrames - TRANSITION_FRAMES;
  }
  total += TRANSITION_FRAMES + OUTRO_DURATION;
  return total;
}
