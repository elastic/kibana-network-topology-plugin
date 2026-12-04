/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { act, render } from '@testing-library/react';
import { FIT_VIEW_OPTIONS, useFitView } from './use_fit_view';

const mockFitView = jest.fn().mockResolvedValue(true);

jest.mock('@xyflow/react', () => ({
  ...jest.requireActual('@xyflow/react'),
  useReactFlow: () => ({ fitView: mockFitView }),
}));

let fit: ReturnType<typeof useFitView>;
const Probe: React.FC = () => {
  fit = useFitView();
  return null;
};

describe('useFitView', () => {
  beforeEach(() => mockFitView.mockClear());

  it('fits with the shared options', async () => {
    render(<Probe />);

    await act(async () => {
      await fit();
    });

    expect(mockFitView).toHaveBeenCalledWith(FIT_VIEW_OPTIONS);
  });

  // A small graph must not be magnified: React Flow would otherwise zoom in to the
  // map's own maxZoom (4) to fill the frame.
  it('never zooms in past 100%', () => {
    expect(FIT_VIEW_OPTIONS.maxZoom).toBeLessThanOrEqual(1);
  });

  it('keeps a stable function identity across renders', () => {
    const { rerender } = render(<Probe />);
    const first = fit;

    rerender(<Probe />);

    expect(fit).toBe(first);
  });
});
