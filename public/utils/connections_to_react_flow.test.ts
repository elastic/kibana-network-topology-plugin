/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { ConnectionRole, ConnectionsGraph, ConnectionsLink, ConnectionsNode } from '../../common';
import { CONNECTION_GROUP_PALETTE, CONNECTION_ROLE_COLORS } from '../../common';
import { connectionNodeBox, connectionsToReactFlow, sqrtScale } from './connections_to_react_flow';
import { NODE_BOX_WIDTH, NODE_CIRCLE_SIZE } from './edge_geometry';

const node = (
  id: string,
  role: ConnectionRole,
  overrides: Partial<ConnectionsNode> = {}
): ConnectionsNode => ({ id, role, sessions: 10, degree: 1, ...overrides });

const link = (
  source: string,
  target: string,
  overrides: Partial<ConnectionsLink> = {}
): ConnectionsLink => ({ id: `${source}→${target}`, source, target, sessions: 10, ...overrides });

const graph = (nodes: ConnectionsNode[], links: ConnectionsLink[]): ConnectionsGraph => ({
  nodes,
  links,
  truncated: false,
  took: 1,
});

describe('sqrtScale', () => {
  it('returns the minimum when the graph has no volume to scale against', () => {
    expect(sqrtScale(0, 4, 20)(0)).toBe(4);
    expect(sqrtScale(1, 4, 20)(1)).toBe(4);
  });

  it('reaches the maximum at the busiest value and clamps above it', () => {
    const scale = sqrtScale(100, 4, 24);
    expect(scale(100)).toBeCloseTo(24);
    expect(scale(10_000)).toBe(24);
  });

  it('is monotonic and ignores negative input', () => {
    const scale = sqrtScale(100, 4, 24);
    expect(scale(25)).toBeLessThan(scale(50));
    expect(scale(-5)).toBe(4);
  });
});

describe('connectionsToReactFlow', () => {
  it('returns empty arrays for an empty graph', () => {
    expect(connectionsToReactFlow(graph([], []))).toEqual({ nodes: [], edges: [] });
  });

  it('maps nodes to connection nodes carrying their data and a stripped label', () => {
    const { nodes } = connectionsToReactFlow(
      graph(
        [node('dc-a::10.0.0.1', 'source', { group: 'dc-a', bytes: 5, packets: 2, degree: 3 })],
        []
      )
    );

    expect(nodes).toHaveLength(1);
    expect(nodes[0]).toMatchObject({
      id: 'dc-a::10.0.0.1',
      type: 'connection',
      data: {
        label: '10.0.0.1',
        role: 'source',
        group: 'dc-a',
        sessions: 10,
        bytes: 5,
        packets: 2,
        degree: 3,
      },
    });
  });

  it('colours by role when no groups are present', () => {
    const { nodes } = connectionsToReactFlow(
      graph([node('a', 'source'), node('b', 'destination'), node('c', 'both')], [])
    );
    const colours = nodes.map((n) => n.data.fillColor);

    expect(colours).toEqual([
      CONNECTION_ROLE_COLORS.source,
      CONNECTION_ROLE_COLORS.destination,
      CONNECTION_ROLE_COLORS.both,
    ]);
  });

  it('colours grouped sources by group and leaves destinations on their role colour', () => {
    const { nodes } = connectionsToReactFlow(
      graph(
        [
          node('g1::a', 'source', { group: 'g1' }),
          node('g2::b', 'source', { group: 'g2' }),
          node('d', 'destination'),
        ],
        []
      )
    );

    expect(nodes[0].data.fillColor).toBe(CONNECTION_GROUP_PALETTE[0]);
    expect(nodes[1].data.fillColor).toBe(CONNECTION_GROUP_PALETTE[1]);
    expect(nodes[2].data.fillColor).toBe(CONNECTION_ROLE_COLORS.destination);
  });

  it('scales circle size and stroke width by sessions, busiest largest', () => {
    const { nodes, edges } = connectionsToReactFlow(
      graph(
        [
          node('a', 'source', { sessions: 1000 }),
          node('b', 'destination', { sessions: 10 }),
          node('c', 'destination', { sessions: 1000 }),
        ],
        [link('a', 'b', { sessions: 10 }), link('a', 'c', { sessions: 1000 })]
      )
    );

    expect(nodes[0].data.circleSize).toBe(NODE_CIRCLE_SIZE);
    expect(nodes[1].data.circleSize).toBeLessThan(nodes[0].data.circleSize);
    expect(edges[1].data!.strokeWidth).toBeGreaterThan(edges[0].data!.strokeWidth);
    expect(edges[1].data!.strokeWidth).toBe(6);
  });

  it('drops dangling and self links but keeps every node', () => {
    const { nodes, edges } = connectionsToReactFlow(
      graph(
        [node('a', 'source'), node('b', 'destination')],
        [link('a', 'b'), link('a', 'missing'), link('missing', 'b'), link('a', 'a')]
      )
    );

    expect(nodes).toHaveLength(2);
    expect(edges.map((e) => e.id)).toEqual(['a→b']);
  });

  it('places sources above their destinations', () => {
    const { nodes } = connectionsToReactFlow(
      graph(
        [node('src', 'source'), node('dst1', 'destination'), node('dst2', 'destination')],
        [link('src', 'dst1'), link('src', 'dst2')]
      )
    );
    const y = (id: string) => nodes.find((n) => n.id === id)!.position.y;

    expect(y('src')).toBeLessThan(y('dst1'));
    expect(y('dst1')).toBe(y('dst2'));
  });

  it('lays out disconnected islands side by side without overlap', () => {
    const { nodes } = connectionsToReactFlow(
      graph(
        [
          node('a', 'source'),
          node('b', 'destination'),
          node('c', 'source'),
          node('d', 'destination'),
        ],
        [link('a', 'b'), link('c', 'd')]
      )
    );
    const xs = nodes.map((n) => n.position.x);

    expect(new Set(xs.map((x) => Math.round(x))).size).toBeGreaterThan(1);
    const unique = new Set(nodes.map((n) => `${n.position.x},${n.position.y}`));
    expect(unique.size).toBe(nodes.length);
  });

  it('snaps positions to whole pixels', () => {
    const { nodes } = connectionsToReactFlow(
      graph(
        [node('a', 'source'), node('b', 'destination'), node('c', 'destination')],
        [link('a', 'b'), link('a', 'c')]
      )
    );

    for (const { position } of nodes) {
      expect(Number.isInteger(position.x)).toBe(true);
      expect(Number.isInteger(position.y)).toBe(true);
    }
  });

  it('seeds edge handles for a top-to-bottom layout and marks edges unselectable', () => {
    const { edges } = connectionsToReactFlow(
      graph([node('a', 'source'), node('b', 'destination')], [link('a', 'b')])
    );

    expect(edges[0]).toMatchObject({
      type: 'connection',
      sourceHandle: 'bottom',
      targetHandle: 'top',
      selectable: false,
    });
  });

  it('copes with a source/destination cycle', () => {
    const { nodes, edges } = connectionsToReactFlow(
      graph([node('a', 'both'), node('b', 'both')], [link('a', 'b'), link('b', 'a')])
    );

    expect(nodes).toHaveLength(2);
    expect(edges).toHaveLength(2);
  });
});

describe('connectionNodeBox', () => {
  it('covers the node box: its position, the fixed width, and circle plus label height', () => {
    const { nodes } = connectionsToReactFlow(
      graph([node('a', 'source', { sessions: 1000 }), node('b', 'destination')], [link('a', 'b')])
    );
    const [a] = nodes;

    expect(connectionNodeBox(a)).toEqual({
      x: a.position.x,
      y: a.position.y,
      width: NODE_BOX_WIDTH,
      height: a.data.circleSize + 32,
    });
  });
});
