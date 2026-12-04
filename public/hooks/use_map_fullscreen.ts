/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback, useEffect, useState } from 'react';

/**
 * In-page fullscreen for a map: the frame is pinned over the viewport with CSS
 * rather than the browser Fullscreen API, because EUI tooltips, popovers and
 * flyouts portal to <body> and would be invisible inside a natively fullscreen
 * element. Escape leaves fullscreen unless `escapeEnabled` is false — pass false
 * while a flyout is open, since Escape should close that first.
 */
export const useMapFullscreen = (
  escapeEnabled: boolean
): { isFullscreen: boolean; toggleFullscreen: () => void } => {
  const [isFullscreen, setIsFullscreen] = useState(false);

  const toggleFullscreen = useCallback(() => setIsFullscreen((prev) => !prev), []);

  useEffect(() => {
    if (!isFullscreen || !escapeEnabled) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setIsFullscreen(false);
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isFullscreen, escapeEnabled]);

  return { isFullscreen, toggleFullscreen };
};
