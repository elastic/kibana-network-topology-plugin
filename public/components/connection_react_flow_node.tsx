/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { memo, useState } from 'react';
import {
  Handle,
  Position,
  useStore as useReactFlowStore,
  type Node,
  type NodeProps,
} from '@xyflow/react';
import {
  EuiDescriptionList,
  EuiFlexGroup,
  EuiFlexItem,
  EuiTextColor,
  EuiTextTruncate,
  EuiTitle,
  EuiToolTip,
  useEuiTheme,
} from '@elastic/eui';
import { css } from '@emotion/react';
import type { ConnectionNodeData } from '../utils/connections_to_react_flow';
import { NODE_BOX_WIDTH } from '../utils/edge_geometry';
import { formatBytes, formatCount } from '../utils/format';
import { useSetHighlightedNode } from '../hooks/use_highlighted_node';

// Below this zoom the label is too small to read, and every label is real DOM —
// the dominant rendering cost on a large graph. Same threshold as the topology map.
const LABEL_MIN_ZOOM = 0.5;

type ConnectionFlowNode = Node<ConnectionNodeData, 'connection'>;

export const ConnectionReactFlowNode = memo(
  ({ id, data, selected, dragging }: NodeProps<ConnectionFlowNode>) => {
    const { euiTheme } = useEuiTheme();
    const setHighlighted = useSetHighlightedNode();

    const [hovered, setHovered] = useState(false);
    const [focused, setFocused] = useState(false);
    // Same triggers as the EuiToolTip, so the label darkens exactly when the
    // tooltip is visible.
    const previewVisible = hovered || focused;

    // Selecting a boolean rather than the zoom value itself means a node only
    // re-renders when it crosses the threshold, not on every zoom tick.
    const showLabel = useReactFlowStore((s) => s.transform[2] > LABEL_MIN_ZOOM);

    const { circleSize, fillColor, label, role, group, sessions, degree, bytes, packets } = data;

    const borderWidth = selected ? 4 : 3;
    const borderColor = selected ? euiTheme.colors.primary : euiTheme.colors.lightShade;
    // Outer halo in the node's own fill colour; 8-digit hex suffix = ~50% alpha.
    const boxShadow = selected ? `0 0 0 4px ${fillColor}80` : 'none';
    const cursor = dragging ? 'grabbing' : 'pointer';

    const ariaLabel = `${role} node: ${label}${group ? `, group ${group}` : ''}, ${formatCount(
      sessions
    )} sessions`;

    const listItems = [
      ...(group ? [{ title: <EuiTextColor color="ghost">Group</EuiTextColor>, description: group }] : []),
      { title: <EuiTextColor color="ghost">Role</EuiTextColor>, description: role },
      {
        title: <EuiTextColor color="ghost">Sessions</EuiTextColor>,
        description: formatCount(sessions),
      },
      { title: <EuiTextColor color="ghost">Peers</EuiTextColor>, description: formatCount(degree) },
      ...(bytes !== undefined
        ? [{ title: <EuiTextColor color="ghost">Bytes</EuiTextColor>, description: formatBytes(bytes) }]
        : []),
      ...(packets !== undefined
        ? [
            {
              title: <EuiTextColor color="ghost">Packets</EuiTextColor>,
              description: formatCount(packets),
            },
          ]
        : []),
    ];

    const wrapperStyles = css`
      cursor: ${cursor};
      /* Fixed width keeps edge anchors stable as the label appears and disappears
         with zoom — see NODE_BOX_WIDTH. */
      width: ${NODE_BOX_WIDTH}px;
    `;

    const handleStyles = css`
      visibility: hidden;
    `;

    const circleStyles = css`
      width: ${circleSize}px;
      height: ${circleSize}px;
      border-radius: 50%;
      background: ${fillColor};
      border: ${borderWidth}px solid ${borderColor};
      box-shadow: ${boxShadow};
      cursor: ${cursor};
      pointer-events: all;
      flex-shrink: 0;
    `;

    const labelStyles = css`
      text-align: center;
      pointer-events: none;
      /* The toolbar's "Show labels" switch flips an attribute on the graph container,
         so toggling never re-renders individual nodes. */
      [data-labels='off'] & {
        display: none;
      }
    `;

    const nodeBody = (
      <EuiFlexGroup direction="column" alignItems="center" gutterSize="xs" responsive={false}>
        <EuiFlexItem grow={false}>
          <Handle type="source" id="top" position={Position.Top} css={handleStyles} isConnectable={false} />
          <Handle
            type="source"
            id="bottom"
            position={Position.Bottom}
            css={handleStyles}
            isConnectable={false}
          />
          {/* Left/right anchor to the circle's own vertical centre, not the whole
              node's midpoint, which would fall in the label text below the circle. */}
          <Handle
            type="source"
            id="left"
            position={Position.Left}
            css={handleStyles}
            isConnectable={false}
            style={{ top: circleSize / 2 }}
          />
          <Handle
            type="source"
            id="right"
            position={Position.Right}
            css={handleStyles}
            isConnectable={false}
            style={{ top: circleSize / 2 }}
          />
          <div
            css={circleStyles}
            role="button"
            tabIndex={0}
            aria-label={ariaLabel}
            aria-pressed={!!selected}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
          />
        </EuiFlexItem>
        {/* Hidden, not just shrunk, once zoomed far enough out to be unreadable.
            Safe for screen readers: the circle's aria-label already names the node. */}
        {showLabel && (
          <EuiFlexItem grow={false} aria-hidden="true" css={labelStyles}>
            <EuiTextTruncate text={label} width={NODE_BOX_WIDTH}>
              {(truncatedLabel) => (
                <EuiTitle size="xs">
                  <p css={css`text-align: center;`}>
                    <EuiTextColor color={selected || previewVisible ? 'default' : 'subdued'}>
                      {truncatedLabel}
                    </EuiTextColor>
                  </p>
                </EuiTitle>
              )}
            </EuiTextTruncate>
          </EuiFlexItem>
        )}
      </EuiFlexGroup>
    );

    return (
      <div
        onMouseEnter={() => {
          setHovered(true);
          setHighlighted(id);
        }}
        onMouseLeave={() => {
          setHovered(false);
          setHighlighted(null);
        }}
        css={wrapperStyles}
      >
        {dragging ? (
          nodeBody
        ) : (
          <EuiToolTip
            title={label}
            content={<EuiDescriptionList type="column" compressed listItems={listItems} />}
            position="right"
            // Block display keeps the circle on the node box's centre, which edge
            // anchors are computed from (see getCircleCentre).
            display="block"
            disableScreenReaderOutput
          >
            {nodeBody}
          </EuiToolTip>
        )}
      </div>
    );
  }
);

ConnectionReactFlowNode.displayName = 'ConnectionReactFlowNode';
