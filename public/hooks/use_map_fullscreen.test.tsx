/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { act, render } from '@testing-library/react';
import { useMapFullscreen } from './use_map_fullscreen';

let api: ReturnType<typeof useMapFullscreen>;
const Probe: React.FC<{ escapeEnabled: boolean }> = ({ escapeEnabled }) => {
  api = useMapFullscreen(escapeEnabled);
  return null;
};

const pressEscape = () =>
  act(() => {
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));
  });

describe('useMapFullscreen', () => {
  it('toggles in and out of fullscreen', () => {
    render(<Probe escapeEnabled />);
    expect(api.isFullscreen).toBe(false);

    act(() => api.toggleFullscreen());
    expect(api.isFullscreen).toBe(true);

    act(() => api.toggleFullscreen());
    expect(api.isFullscreen).toBe(false);
  });

  it('leaves fullscreen on Escape', () => {
    render(<Probe escapeEnabled />);
    act(() => api.toggleFullscreen());

    pressEscape();

    expect(api.isFullscreen).toBe(false);
  });

  it('leaves Escape to an open flyout when escape is disabled', () => {
    render(<Probe escapeEnabled={false} />);
    act(() => api.toggleFullscreen());

    pressEscape();

    expect(api.isFullscreen).toBe(true);
  });
});
