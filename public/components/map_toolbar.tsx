/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useState } from 'react';
import type { PropsWithChildren, ReactNode } from 'react';
import {
  EuiButtonIcon,
  EuiFlexGroup,
  EuiPanel,
  EuiPopover,
  EuiPopoverTitle,
  EuiToolTip,
  useEuiTheme,
  type CommonProps,
} from '@elastic/eui';
import { css } from '@emotion/react';
import { useReactFlow, useStore, type ReactFlowState } from '@xyflow/react';
import { useFitView } from '../hooks/use_fit_view';

// A left-hand toolbar in the style of APM's service map: grouped icon buttons, with
// the legend, settings and notices tucked into popovers so they cost no map height.
// Zoom icons and order mirror the Security solution's graph; reset layout is ours.
const ZOOM_IN_ICON = 'plusInCircle';
const ZOOM_OUT_ICON = 'minusInCircle';
const FIT_VIEW_ICON = 'continuityWithin';
const FULLSCREEN_ICON = 'fullScreen';
const FULLSCREEN_EXIT_ICON = 'fullScreenExit';
const RESET_LAYOUT_ICON = 'refresh';
const LEGEND_ICON = 'question';
const SETTINGS_ICON = 'gear';
const NOTICES_ICON = 'warning';

// Disable the zoom buttons once the viewport is clamped, rather than leaving
// them clickable no-ops.
const zoomLimitSelector = (s: ReactFlowState) => ({
  minZoomReached: s.transform[2] <= s.minZoom,
  maxZoomReached: s.transform[2] >= s.maxZoom,
});

interface ToolbarPopoverProps {
  iconType: string;
  label: string;
  title: string;
  testSubj: string;
  color?: 'text' | 'warning';
  width?: number;
}

const ToolbarPopover: React.FC<PropsWithChildren<ToolbarPopoverProps>> = ({
  iconType,
  label,
  title,
  testSubj,
  color = 'text',
  width = 320,
  children,
}) => {
  const [isOpen, setIsOpen] = useState(false);

  return (
    <EuiPopover
      isOpen={isOpen}
      closePopover={() => setIsOpen(false)}
      anchorPosition="rightUp"
      panelPaddingSize="m"
      panelStyle={{ width }}
      button={
        <EuiToolTip content={label} disableScreenReaderOutput>
          <EuiButtonIcon
            display="empty"
            color={color}
            size="s"
            iconType={iconType}
            onClick={() => setIsOpen((open) => !open)}
            aria-label={label}
            aria-expanded={isOpen}
            data-test-subj={testSubj}
          />
        </EuiToolTip>
      }
    >
      <EuiPopoverTitle paddingSize="s">{title}</EuiPopoverTitle>
      {children}
    </EuiPopover>
  );
};

interface Props extends CommonProps {
  /** Clears drag overrides and re-runs the layout algorithm. */
  onResetLayout: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  /** Contents of the legend popover: counts, colour keys, visibility toggles. */
  legend: ReactNode;
  /** Contents of the settings popover. The button is omitted when not provided. */
  settings?: ReactNode;
  /** Contents of the notices popover. The warning button is omitted when not provided. */
  notices?: ReactNode;
}

export const MapToolbar: React.FC<Props> = ({
  onResetLayout,
  isFullscreen,
  onToggleFullscreen,
  legend,
  settings,
  notices,
  ...rest
}) => {
  const { euiTheme } = useEuiTheme();
  const { zoomIn, zoomOut } = useReactFlow();
  const fitView = useFitView();
  const { minZoomReached, maxZoomReached } = useStore(zoomLimitSelector);

  const containerStyles = css`
    display: flex;
    flex-direction: column;
    gap: ${euiTheme.size.s};
    margin: ${euiTheme.size.s};
    z-index: ${euiTheme.levels.content};

    @media (max-width: 960px) {
      margin: ${euiTheme.size.xxs};
    }
  `;

  const buttonStyles = css`
    min-inline-size: calc(${euiTheme.size.base} * 2);
    min-block-size: calc(${euiTheme.size.base} * 2);
  `;

  const group = (children: ReactNode) => (
    <EuiPanel hasBorder hasShadow={false} paddingSize="none" borderRadius="m" grow={false}>
      <EuiFlexGroup
        direction="column"
        gutterSize="none"
        alignItems="center"
        justifyContent="center"
        responsive={false}
      >
        {children}
      </EuiFlexGroup>
    </EuiPanel>
  );

  const fullscreenLabel = isFullscreen ? 'Exit fullscreen' : 'Fullscreen';

  return (
    <div css={containerStyles} data-test-subj="mapToolbar" {...rest}>
      {group(
        <>
          <EuiToolTip content="Zoom in" disableScreenReaderOutput>
            <EuiButtonIcon
              display="empty"
              color="text"
              size="s"
              iconType={ZOOM_IN_ICON}
              onClick={() => zoomIn()}
              disabled={maxZoomReached}
              aria-label="Zoom in"
              data-test-subj="mapToolbarZoomIn"
              css={buttonStyles}
            />
          </EuiToolTip>
          <EuiToolTip content="Zoom out" disableScreenReaderOutput>
            <EuiButtonIcon
              display="empty"
              color="text"
              size="s"
              iconType={ZOOM_OUT_ICON}
              onClick={() => zoomOut()}
              disabled={minZoomReached}
              aria-label="Zoom out"
              data-test-subj="mapToolbarZoomOut"
              css={buttonStyles}
            />
          </EuiToolTip>
        </>
      )}
      {group(
        <>
          <EuiToolTip content="Fit view" disableScreenReaderOutput>
            <EuiButtonIcon
              display="empty"
              color="text"
              size="s"
              iconType={FIT_VIEW_ICON}
              onClick={() => fitView()}
              aria-label="Fit view"
              data-test-subj="mapToolbarFitView"
              css={buttonStyles}
            />
          </EuiToolTip>
          <EuiToolTip content={fullscreenLabel} disableScreenReaderOutput>
            <EuiButtonIcon
              display="empty"
              color="text"
              size="s"
              iconType={isFullscreen ? FULLSCREEN_EXIT_ICON : FULLSCREEN_ICON}
              onClick={onToggleFullscreen}
              aria-label={fullscreenLabel}
              aria-pressed={isFullscreen}
              data-test-subj="mapToolbarFullscreen"
              css={buttonStyles}
            />
          </EuiToolTip>
          <EuiToolTip content="Reset layout" disableScreenReaderOutput>
            <EuiButtonIcon
              display="empty"
              color="text"
              size="s"
              iconType={RESET_LAYOUT_ICON}
              onClick={onResetLayout}
              aria-label="Reset layout"
              data-test-subj="mapToolbarResetLayout"
              css={buttonStyles}
            />
          </EuiToolTip>
        </>
      )}
      {group(
        <>
          <ToolbarPopover
            iconType={LEGEND_ICON}
            label="Legend"
            title="Legend"
            testSubj="mapToolbarLegend"
          >
            {legend}
          </ToolbarPopover>
          {settings ? (
            <ToolbarPopover
              iconType={SETTINGS_ICON}
              label="Map settings"
              title="Map settings"
              testSubj="mapToolbarSettings"
            >
              {settings}
            </ToolbarPopover>
          ) : null}
          {notices ? (
            <ToolbarPopover
              iconType={NOTICES_ICON}
              label="Notices"
              title="Notices"
              testSubj="mapToolbarNotices"
              color="warning"
              width={380}
            >
              {notices}
            </ToolbarPopover>
          ) : null}
        </>
      )}
    </div>
  );
};
