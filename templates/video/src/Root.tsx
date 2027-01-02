import React from 'react';
import {Composition} from 'remotion';
import example from '../edits/example.json';
import beat from '../edits/beat.json';
import {Beat, plan, type BeatEdit} from './Beat';
import {Short, starts, type Edit} from './Short';

export const Root: React.FC = () => (
  <>
    <Composition
      id="Short"
      component={Short}
      defaultProps={example as Edit}
      // size, rate and length come from the edit file that build.mjs passes with --props
      calculateMetadata={({props}) => ({width: props.width, height: props.height, fps: props.fps, durationInFrames: starts(props).total})}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={300}
    />
    <Composition
      id="Beat"
      component={Beat}
      defaultProps={beat as BeatEdit}
      // the same for a film cut to music: scripts/beat-build.mjs passes edits/beat.json
      calculateMetadata={({props}) => ({width: props.width, height: props.height, fps: props.fps, durationInFrames: plan(props).total})}
      width={1080}
      height={1920}
      fps={30}
      durationInFrames={300}
    />
  </>
);
