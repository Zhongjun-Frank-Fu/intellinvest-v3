import React from 'react';
import { Composition } from 'remotion';
import {
  WalkthroughComposition,
  getTotalDuration,
} from './WalkthroughComposition';

export const RemotionRoot: React.FC = () => {
  const totalDuration = getTotalDuration();

  return (
    <>
      <Composition
        id="WalkthroughComposition"
        component={WalkthroughComposition}
        durationInFrames={totalDuration}
        fps={30}
        width={1920}
        height={1080}
        defaultProps={{}}
      />
    </>
  );
};
