/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { render } from '@testing-library/react';
import type { Box } from '../utils/fit_viewport';
import { useFitOnLayout } from './use_fit_on_layout';

const mockSetViewport = jest.fn().mockResolvedValue(true);
let mockFrame = { width: 1000, height: 500 };

jest.mock('@xyflow/react', () => ({
  ...jest.requireActual('@xyflow/react'),
  useReactFlow: () => ({ setViewport: mockSetViewport }),
  useStore: (selector: (s: { width: number; height: number }) => number) => selector(mockFrame),
}));

interface ProbeProps {
  boxes: Box[];
  dataIsCurrent: boolean;
  fitKey: string;
}
const Probe: React.FC<ProbeProps> = (props) => {
  useFitOnLayout(props);
  return null;
};

// A narrow graph and a wide one, as the User -> Host and Source -> Destination data lay out.
const narrow: Box[] = [{ x: 40, y: 40, width: 120, height: 92 }];
const wide: Box[] = [
  { x: 40, y: 40, width: 120, height: 92 },
  { x: 1640, y: 40, width: 120, height: 92 },
];

/** The flow-space x that a viewport puts at the centre of the frame. */
const centreXOf = (call: number) => {
  const { x, zoom } = mockSetViewport.mock.calls[call][0];
  return (mockFrame.width / 2 - x) / zoom;
};

describe('useFitOnLayout', () => {
  beforeEach(() => {
    mockSetViewport.mockClear();
    mockFrame = { width: 1000, height: 500 };
  });

  it('fits the first layout once its data is current', () => {
    render(<Probe boxes={narrow} dataIsCurrent fitKey="a" />);

    expect(mockSetViewport).toHaveBeenCalledTimes(1);
    expect(centreXOf(0)).toBeCloseTo(100); // the centre of the narrow graph
  });

  it('waits until the data for the current inputs has arrived', () => {
    render(<Probe boxes={narrow} dataIsCurrent={false} fitKey="a" />);

    expect(mockSetViewport).not.toHaveBeenCalled();
  });

  // The regression behind the swapped viewports: switching inputs re-derived the OLD
  // layout (new object, old contents) before the new data landed, and that stale layout
  // was fitted and the fit consumed.
  it('fits the new graph, not the old one re-derived while its data is pending', () => {
    const { rerender } = render(<Probe boxes={narrow} dataIsCurrent fitKey="narrow" />);
    mockSetViewport.mockClear();

    // Inputs change: the key moves on but the data is still the old graph, and the old
    // layout is re-derived several times (fresh arrays, same contents).
    rerender(<Probe boxes={[...narrow]} dataIsCurrent={false} fitKey="wide" />);
    rerender(<Probe boxes={[...narrow]} dataIsCurrent={false} fitKey="wide" />);
    expect(mockSetViewport).not.toHaveBeenCalled();

    // The new data lands.
    rerender(<Probe boxes={wide} dataIsCurrent fitKey="wide" />);

    expect(mockSetViewport).toHaveBeenCalledTimes(1);
    expect(centreXOf(0)).toBeCloseTo(900); // the centre of the wide graph, not the narrow one
  });

  it('does not move the view on a background refresh of the same graph', () => {
    const { rerender } = render(<Probe boxes={wide} dataIsCurrent fitKey="wide" />);
    mockSetViewport.mockClear();

    rerender(<Probe boxes={[...wide]} dataIsCurrent fitKey="wide" />);

    expect(mockSetViewport).not.toHaveBeenCalled();
  });

  it('fits again when the key changes over data that is already current', () => {
    const { rerender } = render(<Probe boxes={wide} dataIsCurrent fitKey="all" />);
    mockSetViewport.mockClear();

    // e.g. focusing a node: same fetch, different subset laid out.
    rerender(<Probe boxes={narrow} dataIsCurrent fitKey="focused" />);

    expect(mockSetViewport).toHaveBeenCalledTimes(1);
    expect(centreXOf(0)).toBeCloseTo(100);
  });

  it('waits for the frame to have a size, then fits', () => {
    mockFrame = { width: 0, height: 0 };
    const { rerender } = render(<Probe boxes={wide} dataIsCurrent fitKey="a" />);
    expect(mockSetViewport).not.toHaveBeenCalled();

    mockFrame = { width: 1000, height: 500 };
    rerender(<Probe boxes={wide} dataIsCurrent fitKey="a" />);

    expect(mockSetViewport).toHaveBeenCalledTimes(1);
  });

  it('does not use up the fit on an empty result', () => {
    const { rerender } = render(<Probe boxes={[]} dataIsCurrent fitKey="a" />);
    expect(mockSetViewport).not.toHaveBeenCalled();

    rerender(<Probe boxes={wide} dataIsCurrent fitKey="a" />);

    expect(mockSetViewport).toHaveBeenCalledTimes(1);
  });
});
