/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { memo, useMemo } from 'react';
import {
  BaseEdge,
  getBezierPath,
  useInternalNode,
  useStore,
  type Edge,
  type EdgeProps,
} from '@xyflow/react';
import { useEuiTheme } from '@elastic/eui';
import type { ConnectionEdgeData } from '../utils/connections_to_react_flow';
import { getEdgeAnchors } from '../utils/edge_geometry';
import { useIsIncidentToHighlighted } from '../hooks/use_highlighted_node';

type ConnectionFlowEdge = Edge<ConnectionEdgeData, 'connection'>;

const BASE_OPACITY = 0.45;
const HIGHLIGHT_OPACITY = 0.9;

export const ConnectionReactFlowEdge = memo(
  ({ id, source, target, data }: EdgeProps<ConnectionFlowEdge>) => {
    const { euiTheme } = useEuiTheme();

    // Subscribing to both endpoint nodes re-renders this edge whenever either one
    // moves, so the anchors track a drag in progress. The sourceX/targetX props
    // React Flow passes in are deliberately unused — see topology_react_flow_edge.
    const sourceNode = useInternalNode(source);
    const targetNode = useInternalNode(target);

    const hoverHighlighted = useIsIncidentToHighlighted(source, target);
    // Booleans, so the edge only re-renders when its own endpoints' selection flips.
    const endpointSelected = useStore(
      (s) => !!s.nodeLookup.get(source)?.selected || !!s.nodeLookup.get(target)?.selected
    );
    const highlighted = hoverHighlighted || endpointSelected;

    const edgePath = useMemo(() => {
      if (!sourceNode || !targetNode) return null;
      const anchors = getEdgeAnchors(sourceNode, targetNode);
      const [path] = getBezierPath({
        sourceX: anchors.source.x,
        sourceY: anchors.source.y,
        sourcePosition: anchors.source.position,
        targetX: anchors.target.x,
        targetY: anchors.target.y,
        targetPosition: anchors.target.position,
      });
      return path;
    }, [sourceNode, targetNode]);

    // Either endpoint can be briefly absent while React Flow reconciles a refresh.
    if (!edgePath) return null;

    return (
      <BaseEdge
        id={id}
        path={edgePath}
        style={{
          stroke: highlighted ? euiTheme.colors.warning : euiTheme.colors.textSubdued,
          strokeWidth: data?.strokeWidth ?? 1,
          opacity: highlighted ? HIGHLIGHT_OPACITY : BASE_OPACITY,
        }}
      />
    );
  }
);

ConnectionReactFlowEdge.displayName = 'ConnectionReactFlowEdge';
