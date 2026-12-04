/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useLayoutEffect, useRef, useState } from 'react';
import type { PropsWithChildren } from 'react';
import { EuiPanel, useEuiTheme } from '@elastic/eui';
import { css } from '@emotion/react';

// Never shrink below this, however short the window: a map this small is unusable.
const MIN_MAP_HEIGHT = 480;
// Breathing room left beneath the map (EuiPage's bottom padding plus a little).
const BOTTOM_GAP = 32;

interface Props {
  isFullscreen: boolean;
}

/**
 * Frames a map so it claims the rest of the viewport below wherever it starts,
 * instead of a fixed height. React Flow sizes itself from its container and nothing
 * in the page chain gives that container a definite height, so one is measured here.
 *
 * The outer box always keeps the measured height so the page does not reflow when
 * the inner frame is pinned over the viewport for fullscreen.
 */
export const MapFrame: React.FC<PropsWithChildren<Props>> = ({ isFullscreen, children }) => {
  const { euiTheme } = useEuiTheme();
  const slotRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(MIN_MAP_HEIGHT);

  // Runs after every render: strips above the map appear and disappear (notices,
  // validation messages), which moves its top edge without resizing the window.
  // setHeight bails out when the value is unchanged, so this cannot loop.
  useLayoutEffect(() => {
    const measure = () => {
      const slot = slotRef.current;
      if (!slot || isFullscreen) return;
      const { top } = slot.getBoundingClientRect();
      setHeight(Math.max(MIN_MAP_HEIGHT, Math.floor(window.innerHeight - top - BOTTOM_GAP)));
    };
    measure();
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  });

  const slotStyles = css`
    height: ${height}px;
  `;

  const panelStyles = css`
    overflow: hidden;
    height: 100%;
    ${isFullscreen
      ? `
    position: fixed;
    inset: 0;
    height: 100vh;
    border-radius: 0;
    /* Above Kibana's header; EUI flyouts, popovers and tooltips sit higher still. */
    z-index: ${Number(euiTheme.levels.header) + 1};
  `
      : ''}
  `;

  return (
    <div ref={slotRef} css={slotStyles}>
      <EuiPanel hasBorder hasShadow={false} paddingSize="none" css={panelStyles}>
        {children}
      </EuiPanel>
    </div>
  );
};
