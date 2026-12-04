/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React from 'react';
import { act, render } from '@testing-library/react';
import { Position, ReactFlowProvider, type Edge, type EdgeProps, type Node } from '@xyflow/react';
import { EuiProvider } from '@elastic/eui';
import { HighlightedNodeProvider, useSetHighlightedNode } from '../hooks/use_highlighted_node';
import type { ConnectionEdgeData, ConnectionNodeData } from '../utils/connections_to_react_flow';
import { ConnectionReactFlowEdge } from './connection_react_flow_edge';

const nodeData: ConnectionNodeData = {
  label: 'n',
  role: 'source',
  sessions: 2,
  degree: 1,
  fillColor: '#0077CC',
  circleSize: 60,
};

const flowNode = (id: string, y: number): Node<ConnectionNodeData> => ({
  id,
  position: { x: 0, y },
  data: nodeData,
  width: 120,
  height: 92,
});

const edgeProps = {
  id: 'a→b',
  source: 'a',
  target: 'b',
  data: { sessions: 2, strokeWidth: 6 },
  sourceX: 0,
  sourceY: 0,
  targetX: 0,
  targetY: 100,
  sourcePosition: Position.Bottom,
  targetPosition: Position.Top,
} as unknown as EdgeProps<Edge<ConnectionEdgeData, 'connection'>>;

// Exposes the hover setter the node component would call on mouse enter/leave.
let setHighlighted: (nodeId: string | null) => void = () => {};
const HoverProbe: React.FC = () => {
  setHighlighted = useSetHighlightedNode();
  return null;
};

const renderEdge = () =>
  render(
    <EuiProvider>
      <ReactFlowProvider initialNodes={[flowNode('a', 0), flowNode('b', 200)]}>
        <HighlightedNodeProvider>
          <HoverProbe />
          <svg>
            <ConnectionReactFlowEdge {...edgeProps} />
          </svg>
        </HighlightedNodeProvider>
      </ReactFlowProvider>
    </EuiProvider>
  );

const strokeOf = (container: HTMLElement) =>
  (container.querySelector('path.react-flow__edge-path') as SVGPathElement).style.stroke;

describe('ConnectionReactFlowEdge', () => {
  // Kibana 8.x runs React 17: this guards against reaching for React 18-only hooks
  // (e.g. useSyncExternalStore), which type-check against @types/react 18 but throw
  // at runtime the first time an edge renders.
  it('renders a path between two measured nodes', () => {
    const { container } = renderEdge();

    expect(container.querySelector('path.react-flow__edge-path')).not.toBeNull();
  });

  it('highlights when either endpoint is hovered and reverts on leave', () => {
    const { container } = renderEdge();
    const resting = strokeOf(container);

    act(() => setHighlighted('a'));
    const highlighted = strokeOf(container);
    expect(highlighted).not.toBe(resting);

    act(() => setHighlighted('b'));
    expect(strokeOf(container)).toBe(highlighted);

    act(() => setHighlighted(null));
    expect(strokeOf(container)).toBe(resting);
  });

  it('ignores hovering an unrelated node', () => {
    const { container } = renderEdge();
    const resting = strokeOf(container);

    act(() => setHighlighted('elsewhere'));

    expect(strokeOf(container)).toBe(resting);
  });
});
