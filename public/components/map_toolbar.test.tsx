/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { EuiProvider } from '@elastic/eui';
import { MapToolbar } from './map_toolbar';

const renderToolbar = (props: Partial<React.ComponentProps<typeof MapToolbar>> = {}) => {
  const onResetLayout = jest.fn();
  const onToggleFullscreen = jest.fn();
  render(
    <EuiProvider>
      <ReactFlowProvider>
        <MapToolbar
          onResetLayout={onResetLayout}
          isFullscreen={false}
          onToggleFullscreen={onToggleFullscreen}
          legend={<span>legend contents</span>}
          {...props}
        />
      </ReactFlowProvider>
    </EuiProvider>
  );
  return { onResetLayout, onToggleFullscreen };
};

describe('MapToolbar', () => {
  it('wires the reset and fullscreen buttons', () => {
    const { onResetLayout, onToggleFullscreen } = renderToolbar();

    fireEvent.click(screen.getByLabelText('Reset layout'));
    fireEvent.click(screen.getByLabelText('Fullscreen'));

    expect(onResetLayout).toHaveBeenCalledTimes(1);
    expect(onToggleFullscreen).toHaveBeenCalledTimes(1);
  });

  it('offers to exit fullscreen while fullscreen', () => {
    renderToolbar({ isFullscreen: true });

    expect(screen.getByLabelText('Exit fullscreen')).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the legend in a popover that opens on demand', () => {
    renderToolbar();
    expect(screen.queryByText('legend contents')).toBeNull();

    fireEvent.click(screen.getByLabelText('Legend'));

    expect(screen.getByText('legend contents')).toBeInTheDocument();
  });

  it('omits the settings and notices buttons unless there is something to show', () => {
    renderToolbar();

    expect(screen.queryByLabelText('Map settings')).toBeNull();
    expect(screen.queryByLabelText('Notices')).toBeNull();
  });

  it('shows settings and notices when provided', () => {
    renderToolbar({ settings: <span>a setting</span>, notices: <span>a notice</span> });

    fireEvent.click(screen.getByLabelText('Map settings'));
    expect(screen.getByText('a setting')).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('Notices'));
    expect(screen.getByText('a notice')).toBeInTheDocument();
  });
});
