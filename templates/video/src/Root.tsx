import React from 'react';
import {Composition} from 'remotion';
import example from '../edits/example.json';
import {Short, starts, type Edit} from './Short';

export const Root: React.FC = () => (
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
);
