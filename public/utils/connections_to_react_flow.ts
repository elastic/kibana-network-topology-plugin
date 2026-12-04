/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import Dagre from '@dagrejs/dagre';
import type { Edge, Node } from '@xyflow/react';
import type { ConnectionRole, ConnectionsGraph } from '../../common';
import { CONNECTION_ROLE_COLORS } from '../../common';
import { NODE_BOX_WIDTH, NODE_CIRCLE_SIZE, pickEdgeSides } from './edge_geometry';
import type { Box } from './fit_viewport';
import { buildGroupColorMap, nodeDisplayLabel } from './group_colors';

export interface ConnectionNodeData extends Record<string, unknown> {
  /** Display label with any `{group}::` prefix stripped. */
  label: string;
  role: ConnectionRole;
  group?: string;
  sessions: number;
  bytes?: number;
  packets?: number;
  /** Number of links touching this node. */
  degree: number;
  fillColor: string;
  /** Circle diameter in px, scaled by sessions. Read by edge_geometry to anchor edges. */
  circleSize: number;
}

export interface ConnectionEdgeData extends Record<string, unknown> {
  sessions: number;
  bytes?: number;
  packets?: number;
  /** Stroke width in px, scaled by sessions. */
  strokeWidth: number;
}

const MIN_CIRCLE_SIZE = 24;
const MAX_CIRCLE_SIZE = NODE_CIRCLE_SIZE;
const MIN_LINK_WIDTH = 1;
const MAX_LINK_WIDTH = 6;

// Space beneath the circle for the label (the IP line is not shown in this view).
const LABEL_BLOCK_HEIGHT = 32;
const NODE_SEPARATION = 40;
const RANK_SEPARATION = 100;
const LAYOUT_MARGIN = 40;

/**
 * `clamp(min + sqrt(value) * k, min, max)` with k derived from the graph's
 * busiest element, so sizing stays meaningful whether sessions peak at 10 or 10M.
 */
export const sqrtScale = (
  maxValue: number,
  min: number,
  max: number
): ((value: number) => number) => {
  const k = maxValue > 1 ? (max - min) / Math.sqrt(maxValue) : 0;
  return (value) => Math.max(min, Math.min(max, min + Math.sqrt(Math.max(0, value)) * k));
};

const maxOf = (values: number[]): number => values.reduce((max, v) => Math.max(max, v), 0);

/** A laid-out node's bounding box: the circle plus the label block beneath it. */
export const connectionNodeBox = ({ position, data }: Node<ConnectionNodeData>): Box => ({
  x: position.x,
  y: position.y,
  width: NODE_BOX_WIDTH,
  height: data.circleSize + LABEL_BLOCK_HEIGHT,
});

/**
 * Converts a connections graph into React Flow nodes and edges, laid out as a
 * layered graph: sources on top, destinations beneath, disconnected islands side
 * by side. Mirrors graph_to_react_flow for the topology map.
 *
 * Links whose endpoints are missing (filtered out upstream) and self-links are
 * dropped — neither can be drawn between two distinct circles.
 */
export const connectionsToReactFlow = (
  graph: ConnectionsGraph
): { nodes: Array<Node<ConnectionNodeData>>; edges: Array<Edge<ConnectionEdgeData>> } => {
  if (graph.nodes.length === 0) return { nodes: [], edges: [] };

  const circleSizeOf = sqrtScale(
    maxOf(graph.nodes.map((n) => n.sessions)),
    MIN_CIRCLE_SIZE,
    MAX_CIRCLE_SIZE
  );
  const strokeWidthOf = sqrtScale(
    maxOf(graph.links.map((l) => l.sessions)),
    MIN_LINK_WIDTH,
    MAX_LINK_WIDTH
  );

  // When a groupField is active, grouped source nodes are coloured by group value.
  // Destination nodes (no group prefix) keep their standard role colour.
  const groupColors = buildGroupColorMap(graph.nodes);
  const fillColorOf = (role: ConnectionRole, group?: string): string =>
    (group ? groupColors.get(group) : undefined) ??
    CONNECTION_ROLE_COLORS[role] ??
    CONNECTION_ROLE_COLORS.both;

  const nodeIds = new Set(graph.nodes.map((n) => n.id));
  const links = graph.links.filter(
    (l) => l.source !== l.target && nodeIds.has(l.source) && nodeIds.has(l.target)
  );

  const circleSizes = new Map(graph.nodes.map((n) => [n.id, circleSizeOf(n.sessions)]));

  const g = new Dagre.graphlib.Graph()
    .setGraph({
      rankdir: 'TB',
      nodesep: NODE_SEPARATION,
      ranksep: RANK_SEPARATION,
      marginx: LAYOUT_MARGIN,
      marginy: LAYOUT_MARGIN,
    })
    .setDefaultEdgeLabel(() => ({}));
  for (const n of graph.nodes) {
    g.setNode(n.id, {
      width: NODE_BOX_WIDTH,
      height: (circleSizes.get(n.id) ?? MAX_CIRCLE_SIZE) + LABEL_BLOCK_HEIGHT,
    });
  }
  for (const l of links) g.setEdge(l.source, l.target);
  Dagre.layout(g);

  // Dagre reports node centres; React Flow positions by top-left corner. Rounded
  // to whole pixels to avoid blurry sub-pixel text.
  const positions = new Map<string, { x: number; y: number }>();
  for (const n of graph.nodes) {
    const laidOut = g.node(n.id);
    positions.set(n.id, {
      x: Math.round(laidOut.x - laidOut.width / 2),
      y: Math.round(laidOut.y - laidOut.height / 2),
    });
  }

  const nodes: Array<Node<ConnectionNodeData>> = graph.nodes.map((n) => ({
    id: n.id,
    type: 'connection' as const,
    position: positions.get(n.id) ?? { x: 0, y: 0 },
    data: {
      label: nodeDisplayLabel(n.id),
      role: n.role,
      group: n.group,
      sessions: n.sessions,
      bytes: n.bytes,
      packets: n.packets,
      degree: n.degree,
      fillColor: fillColorOf(n.role, n.group),
      circleSize: circleSizes.get(n.id) ?? MAX_CIRCLE_SIZE,
    },
  }));

  const edges: Array<Edge<ConnectionEdgeData>> = links.map((l) => {
    // Seeds React Flow's own handle assignment; the edge component recomputes
    // anchors from live positions (see edge_geometry).
    const sides = pickEdgeSides(
      positions.get(l.source) ?? { x: 0, y: 0 },
      positions.get(l.target) ?? { x: 0, y: 0 }
    );
    return {
      id: l.id,
      type: 'connection' as const,
      source: l.source,
      target: l.target,
      sourceHandle: sides.source,
      targetHandle: sides.target,
      data: {
        sessions: l.sessions,
        bytes: l.bytes,
        packets: l.packets,
        strokeWidth: strokeWidthOf(l.sessions),
      },
      selectable: false,
    };
  });

  return { nodes, edges };
};
