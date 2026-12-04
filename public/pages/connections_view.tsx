/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ReactFlow,
  ReactFlowProvider,
  ConnectionMode,
  Background,
  Panel,
  useNodesState,
  useEdgesState,
  useReactFlow,
  type Edge,
  type EdgeTypes,
  type Node,
  type NodeMouseHandler,
  type NodeTypes,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import {
  EuiBadge,
  EuiButtonEmpty,
  EuiCallOut,
  EuiComboBox,
  EuiEmptyPrompt,
  EuiFieldNumber,
  EuiFlexGroup,
  EuiFlexItem,
  EuiIconTip,
  EuiLoadingSpinner,
  EuiScreenReaderLive,
  EuiScreenReaderOnly,
  EuiSelect,
  EuiSpacer,
  EuiSwitch,
  EuiText,
  useEuiTheme,
  useGeneratedHtmlId,
} from '@elastic/eui';
import { css } from '@emotion/react';
import type { InspectTab } from '../components/inspect_flyout';
import { InspectFlyout } from '../components/inspect_flyout';
import { serializeConnectionsGraph } from '../utils/serialize_graph';
import type { Filter, Query } from '@kbn/es-query';
import type { DataPublicPluginStart } from '@kbn/data-plugin/public';
import type { UnifiedSearchPublicPluginStart } from '@kbn/unified-search-plugin/public';
import { useKibana } from '@kbn/kibana-react-plugin/public';
import type { CoreStart } from '@kbn/core/public';
import { useApi } from '../hooks/use_api';
import { useDataViewSelector } from '../hooks/use_data_view_selector';
import type { ConnectionsGraph } from '../../common';
import {
  CONNECTION_FIELD_PRESETS,
  CONNECTION_ROLE_COLORS,
  CONNECTIONS_DEFAULTS,
  CONNECTIONS_LIMITS,
} from '../../common';
import { ConnectionNodeFlyout } from '../components/connection_node_flyout';
import { ConnectionReactFlowEdge } from '../components/connection_react_flow_edge';
import { ConnectionReactFlowNode } from '../components/connection_react_flow_node';
import { MapFrame } from '../components/map_frame';
import { MapToolbar } from '../components/map_toolbar';
import { HeaderActions } from '../hooks/header_actions';
import { HighlightedNodeProvider } from '../hooks/use_highlighted_node';
import { useDismissedNotices } from '../hooks/use_dismissed_notices';
import { useMapFullscreen } from '../hooks/use_map_fullscreen';
import { useKeyboardNavigation } from '../hooks/use_keyboard_navigation';
import type { ConnectionEdgeData, ConnectionNodeData } from '../utils/connections_to_react_flow';
import { connectionNodeBox, connectionsToReactFlow } from '../utils/connections_to_react_flow';
import { getFitViewport } from '../utils/fit_viewport';
import { useFitOnLayout } from '../hooks/use_fit_on_layout';
import { applyDragOverrides, recordDragOverrides } from '../utils/drag_overrides';
import type { DragOverrides } from '../utils/drag_overrides';
import { formatCount } from '../utils/format';
import { buildGroupColorMap } from '../utils/group_colors';

// Defined outside the component so the references are stable across renders —
// inline objects would make React Flow remount every node and edge.
const nodeTypes: NodeTypes = { connection: ConnectionReactFlowNode };
const edgeTypes: EdgeTypes = { connection: ConnectionReactFlowEdge };

// Every node and edge is real DOM, so the render budget is tighter than the
// server-side caps — a 200 × 25 request can legitimately return ~5,000 links.
const MAX_RENDER_NODES = 500;
const MAX_RENDER_LINKS = 1000;
// Field and size controls fetch as you change them; this collapses keystrokes
// into a single request.
const FETCH_DEBOUNCE_MS = 300;
// Same zoom range as the topology map.
const MIN_ZOOM = 0.1;
const MAX_ZOOM = 4;
// Module-level so the reference stays stable across renders.
const SNAP_GRID: [number, number] = [1, 1];

/** Kibana field types that can back a `terms` aggregation for this view. */
const PIVOTABLE_FIELD_TYPES = new Set(['ip', 'string', 'number']);

const CUSTOM_PRESET = 'custom';

interface Props {
  from: string;
  to: string;
  refreshKey: number;
}

type KibanaServices = CoreStart & {
  data: DataPublicPluginStart;
  unifiedSearch: UnifiedSearchPublicPluginStart;
};

const ConnectionsViewInner: React.FC<Props> = ({ from, to, refreshKey }) => {
  const api = useApi();
  const { colorMode } = useEuiTheme();
  const { services } = useKibana<KibanaServices>();
  const SearchBar = services.unifiedSearch.ui.SearchBar;
  const getSecurityUrl = useCallback(
    (path: string) => services.application.getUrlForApp('security', { path }),
    [services.application]
  );
  const { selectedDataView, savedDataViews, onChangeDataView } = useDataViewSelector();

  const [srcField, setSrcField] = useState<string>(CONNECTIONS_DEFAULTS.srcField);
  const [dstField, setDstField] = useState<string>(CONNECTIONS_DEFAULTS.dstField);
  const [maxSources, setMaxSources] = useState<number>(CONNECTIONS_DEFAULTS.maxSources);
  const [maxDstPerSource, setMaxDstPerSource] = useState<number>(
    CONNECTIONS_DEFAULTS.maxDstPerSource
  );
  const [minSessions, setMinSessions] = useState<number>(CONNECTIONS_DEFAULTS.minSessions);
  const [groupField, setGroupField] = useState<string>('');
  const [maxGroups, setMaxGroups] = useState<number>(CONNECTIONS_DEFAULTS.maxGroups);

  // query drives the SearchBar display; submittedQuery drives the actual fetch
  const [query, setQuery] = useState<Query>({ language: 'kuery', query: '' });
  const [submittedQuery, setSubmittedQuery] = useState<Query>({ language: 'kuery', query: '' });
  const [filters, setFilters] = useState<Filter[]>([]);

  // The graph together with the inputs it was fetched for, in one state value so the
  // two can never be observed out of step (the fetch callback runs outside React's
  // batching). See useFitOnLayout.
  const [fetched, setFetched] = useState<{ graph: ConnectionsGraph; dataKey: string } | null>(
    null
  );
  const graph = fetched?.graph ?? null;
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedNodeId, setSelectedNodeId] = useState<string | null>(null);
  const [focusNodeId, setFocusNodeId] = useState<string | null>(null);
  const [hiddenNodes, setHiddenNodes] = useState<Set<string>>(new Set());
  const [showLabels, setShowLabels] = useState(true);

  const [showInspect, setShowInspect] = useState(false);
  const [debugResponse, setDebugResponse] = useState<object | null>(null);

  const containerRef = useRef<HTMLDivElement>(null);
  // Positions the operator has dragged nodes to — survive data refreshes.
  const dragOverridesRef = useRef<DragOverrides>(new Map());
  const [nodes, setNodes, onNodesChange] = useNodesState<Node<ConnectionNodeData>>([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState<Edge<ConnectionEdgeData>>([]);

  const indexPattern = selectedDataView?.getIndexPattern();
  const kql = typeof submittedQuery.query === 'string' ? submittedQuery.query : '';
  const filtersJson = filters.length > 0 ? JSON.stringify(filters) : undefined;
  // The inputs that decide *which* graph comes back, as opposed to how much of it
  // (the limits). A fetched graph whose key differs from this one is stale.
  const dataKey = [indexPattern, srcField, dstField, groupField, kql, filtersJson, from, to].join(
    '|'
  );

  useEffect(() => {
    if (!srcField || !dstField) return;
    let cancelled = false;
    setLoading(true);
    const timer = window.setTimeout(() => {
      api
        .fetchConnections({
          index: indexPattern,
          srcField,
          dstField,
          from,
          to,
          kql: kql || undefined,
          filters: filtersJson,
          maxSources: Math.min(Math.max(1, maxSources), CONNECTIONS_LIMITS.maxSources),
          maxDstPerSource: Math.min(
            Math.max(1, maxDstPerSource),
            CONNECTIONS_LIMITS.maxDstPerSource
          ),
          minSessions: Math.max(1, minSessions),
          groupField: groupField || undefined,
          maxGroups: Math.max(1, maxGroups),
        })
        .then((g) => {
          if (cancelled) return;
          setFetched({ graph: g, dataKey });
          setError(null);
          setLoading(false);
        })
        .catch((e) => {
          if (cancelled) return;
          setError(e.body?.message ?? e.message);
          setLoading(false);
        });
    }, FETCH_DEBOUNCE_MS);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    api,
    dataKey,
    indexPattern,
    srcField,
    dstField,
    from,
    to,
    kql,
    filtersJson,
    maxSources,
    maxDstPerSource,
    minSessions,
    groupField,
    maxGroups,
    refreshKey,
  ]);

  // Any new field pair or group change is a different graph — stale focus/hide/selection
  // and stale debug data would be confusing.
  useEffect(() => {
    setSelectedNodeId(null);
    setFocusNodeId(null);
    setHiddenNodes(new Set());
    setDebugResponse(null);
    dragOverridesRef.current.clear();
  }, [srcField, dstField, groupField, indexPattern, from, to, kql, filtersJson]);

  const fieldOptions = useMemo(() => {
    const fields = selectedDataView?.fields ?? [];
    return fields
      .filter((f) => f.aggregatable && PIVOTABLE_FIELD_TYPES.has(f.type) && !f.name.startsWith('_'))
      .map((f) => ({ label: f.name }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [selectedDataView]);

  // Derived rather than stored, so a manual field edit can't desync the dropdown.
  const presetValue = useMemo(() => {
    const i = CONNECTION_FIELD_PRESETS.findIndex((p) => p.src === srcField && p.dst === dstField);
    return i === -1 ? CUSTOM_PRESET : String(i);
  }, [srcField, dstField]);

  const onPresetChange = useCallback((value: string) => {
    const preset = CONNECTION_FIELD_PRESETS[Number(value)];
    if (!preset) return;
    setSrcField(preset.src);
    setDstField(preset.dst);
  }, []);

  const handleAddFilter = useCallback((field: string, value: string, negate: boolean) => {
    setFilters((prev) => [
      ...prev,
      {
        meta: {
          type: 'phrase',
          key: field,
          negate,
          disabled: false,
          alias: null,
          params: { query: value },
        },
        query: { match_phrase: { [field]: value } },
      } as Filter,
    ]);
  }, []);

  const handleInspect = useCallback(() => {
    setShowInspect(true);
    if (debugResponse !== null) return; // already loaded
    api
      .fetchConnections({
        index: indexPattern,
        srcField,
        dstField,
        from,
        to,
        kql: kql || undefined,
        filters: filtersJson,
        maxSources: Math.min(Math.max(1, maxSources), CONNECTIONS_LIMITS.maxSources),
        maxDstPerSource: Math.min(Math.max(1, maxDstPerSource), CONNECTIONS_LIMITS.maxDstPerSource),
        minSessions: Math.max(1, minSessions),
        groupField: groupField || undefined,
        maxGroups: Math.max(1, maxGroups),
        debug: true,
      })
      .then((g) => setDebugResponse(g._debug?.response ?? null))
      .catch(() => setDebugResponse({})); // show empty object on error rather than indefinite spinner
  }, [
    debugResponse,
    api,
    indexPattern,
    srcField,
    dstField,
    from,
    to,
    kql,
    filtersJson,
    maxSources,
    maxDstPerSource,
    minSessions,
    groupField,
    maxGroups,
  ]);

  const handleNodeSelect = useCallback((node: Node<ConnectionNodeData>) => {
    setSelectedNodeId(node.id);
  }, []);
  const handleNodeClick = useCallback<NodeMouseHandler<Node<ConnectionNodeData>>>(
    (_event, node) => handleNodeSelect(node),
    [handleNodeSelect]
  );
  const handleCloseFlyout = useCallback(() => setSelectedNodeId(null), []);
  const handleBackgroundReset = useCallback(() => {
    setSelectedNodeId(null);
    setFocusNodeId(null);
  }, []);
  const toggleHide = useCallback((id: string) => {
    setHiddenNodes((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);
  const toggleFocus = useCallback(
    (id: string) => setFocusNodeId((prev) => (prev === id ? null : id)),
    []
  );

  // Focus → hide → cap, in that order: the operator's intent first, the safety
  // net last.
  const displayed = useMemo(() => {
    if (!graph) return null;
    let nodes = graph.nodes;
    let links = graph.links;

    if (focusNodeId) {
      const neighbourhood = new Set<string>([focusNodeId]);
      for (const l of links) {
        if (l.source === focusNodeId) neighbourhood.add(l.target);
        else if (l.target === focusNodeId) neighbourhood.add(l.source);
      }
      nodes = nodes.filter((n) => neighbourhood.has(n.id));
      links = links.filter((l) => neighbourhood.has(l.source) && neighbourhood.has(l.target));
    }

    if (hiddenNodes.size > 0) {
      nodes = nodes.filter((n) => !hiddenNodes.has(n.id));
      links = links.filter((l) => !hiddenNodes.has(l.source) && !hiddenNodes.has(l.target));
    }

    let capped = false;
    if (links.length > MAX_RENDER_LINKS || nodes.length > MAX_RENDER_NODES) {
      capped = true;
      // The server returns both lists busiest-first, so slicing keeps the
      // most significant part of the graph.
      links = links.slice(0, MAX_RENDER_LINKS);
      const linked = new Set<string>();
      for (const l of links) {
        linked.add(l.source);
        linked.add(l.target);
      }
      nodes = nodes.filter((n) => linked.has(n.id)).slice(0, MAX_RENDER_NODES);
      const kept = new Set(nodes.map((n) => n.id));
      links = links.filter((l) => kept.has(l.source) && kept.has(l.target));
    }

    return { graph: { ...graph, nodes, links }, capped };
  }, [graph, focusNodeId, hiddenNodes]);

  // From the unfiltered graph, so the flyout still works for a hidden node.
  const selectedNode = useMemo(
    () => (selectedNodeId ? graph?.nodes.find((n) => n.id === selectedNodeId) : undefined),
    [graph, selectedNodeId]
  );

  const selectedNodeIdRef = useRef(selectedNodeId);
  selectedNodeIdRef.current = selectedNodeId;

  // Captures terminal drag positions before delegating, so live-drag rendering is
  // untouched while the drop position survives the next data refresh.
  const handleNodesChange = useCallback<typeof onNodesChange>(
    (changes) => {
      recordDragOverrides(changes, dragOverridesRef.current);
      onNodesChange(changes);
    },
    [onNodesChange]
  );

  const displayedGraph = displayed?.graph;
  // Laid out synchronously with the graph, so the fit below always sees the layout
  // that matches what is being shown — never the previous graph's nodes.
  const layout = useMemo(
    () => (displayedGraph ? connectionsToReactFlow(displayedGraph) : null),
    [displayedGraph]
  );

  // Which graph is this: the fetch inputs plus focus and hidden nodes (client-side
  // filters over the same data). The view is fitted once per key — see useFitOnLayout.
  // The time range is part of it: a wider range can lay out far wider than the view
  // the operator is looking at. Auto-refresh re-sends the same range, so it is not.
  const fitKey = [dataKey, focusNodeId, [...hiddenNodes].sort().join(',')].join('|');
  const boxes = useMemo(
    () =>
      layout
        ? applyDragOverrides(layout.nodes, dragOverridesRef.current).map(connectionNodeBox)
        : [],
    [layout]
  );
  const { width: mapWidth, height: mapHeight } = useFitOnLayout({
    boxes,
    dataIsCurrent: fetched?.dataKey === dataKey,
    fitKey,
  });
  const { setViewport } = useReactFlow();

  useEffect(() => {
    if (!layout) return;
    // Selection is carried here rather than by the sync effect below, which does not
    // re-fire on a refresh (selectedNodeId is unchanged) and would lose the highlight.
    setNodes(
      applyDragOverrides(layout.nodes, dragOverridesRef.current).map((n) =>
        n.id === selectedNodeIdRef.current ? { ...n, selected: true } : n
      )
    );
    setEdges(layout.edges);
  }, [layout, setNodes, setEdges]);

  // Keeps React Flow's `selected` flag in step with the open flyout. The identity
  // short-circuit avoids churning node refs, which keeps the node's memo effective.
  useEffect(() => {
    setNodes((nds) =>
      nds.map((n) => {
        const expected = n.id === selectedNodeId;
        return n.selected === expected ? n : { ...n, selected: expected };
      })
    );
  }, [selectedNodeId, setNodes]);

  // Clears drag overrides, re-runs the layout and re-fits the viewport.
  const handleResetLayout = useCallback(() => {
    if (!layout) return;
    dragOverridesRef.current.clear();
    setNodes(layout.nodes.map((n) => (n.id === selectedNodeId ? { ...n, selected: true } : n)));
    const viewport = getFitViewport(layout.nodes.map(connectionNodeBox), {
      width: mapWidth,
      height: mapHeight,
    });
    if (viewport) void setViewport(viewport);
  }, [layout, selectedNodeId, mapWidth, mapHeight, setNodes, setViewport]);

  const mapDescriptionId = useGeneratedHtmlId({ prefix: 'connectionsKeyboardHelp' });
  const { screenReaderAnnouncement } = useKeyboardNavigation({
    nodes,
    edges,
    selectedDeviceId: selectedNodeId,
    onNodeSelect: handleNodeSelect,
    onClose: handleCloseFlyout,
    containerRef,
  });

  // Fills the MapFrame, which owns the height — see MapFrame.
  const canvasContainerStyles = css`
    width: 100%;
    height: 100%;
  `;
  const toolbarStyles = css`
    margin: 0;
  `;
  const overlayStyles = css`
    margin: 8px;
  `;

  // Escape leaves fullscreen only when no flyout is open to claim it first.
  const { isFullscreen, toggleFullscreen } = useMapFullscreen(!selectedNodeId && !showInspect);
  const { isDismissed, dismiss } = useDismissedNotices();

  const dataViewPickerProps = {
    trigger: {
      label: selectedDataView?.getName() ?? 'Select data view',
      title: selectedDataView?.getIndexPattern() ?? '',
    },
    currentDataViewId: selectedDataView?.id,
    savedDataViews,
    onChangeDataView,
  };

  // When a groupField is active, build the group→colour map for the legend.
  const groupColorMap = useMemo(
    () => (graph && groupField ? buildGroupColorMap(graph.nodes) : new Map<string, string>()),
    [graph, groupField]
  );

  // Notices about the data on screen. Shown as dismissible banners until the operator
  // closes them (remembered across visits); after that they live in the toolbar's
  // notices popover, so the information is still one click away.
  const notices = useMemo(() => {
    const list: Array<{ id: string; color: 'warning' | 'primary'; title: string; body: string }> =
      [];
    if (displayed?.graph.truncated) {
      list.push({
        id: 'connections-truncated',
        color: 'warning',
        title: `Showing the top ${Math.min(
          maxSources,
          CONNECTIONS_LIMITS.maxSources
        )} sources and ${Math.min(maxDstPerSource, CONNECTIONS_LIMITS.maxDstPerSource)} peers each`,
        body: 'More pairs matched than were returned. Raise the limits, narrow the time range, or add a filter to see the rest.',
      });
    }
    if (displayed?.capped) {
      list.push({
        id: 'connections-capped',
        color: 'primary',
        title: `Rendering the busiest ${MAX_RENDER_LINKS.toLocaleString()} connections`,
        body: 'The response was larger than the map can render at once. Lower the limits for a full view.',
      });
    }
    return list;
  }, [displayed, maxSources, maxDstPerSource]);
  const bannerNotices = notices.filter((n) => !isDismissed(n.id));
  const dismissedNotices = notices.filter((n) => isDismissed(n.id));

  const hasGraph = !!displayed && displayed.graph.nodes.length > 0;

  return (
    <div style={{ alignSelf: 'flex-start', width: '100%' }}>
      {/* In the page header, not the view, so Inspect stays available when there is no data. */}
      <HeaderActions>
        <EuiButtonEmpty size="s" iconType="inspect" onClick={handleInspect}>
          Inspect
        </EuiButtonEmpty>
      </HeaderActions>

      <SearchBar
        appName="networkTopology"
        useDefaultBehaviors={false}
        indexPatterns={selectedDataView ? [selectedDataView] : []}
        query={query}
        filters={filters}
        showDatePicker={false}
        showFilterBar={true}
        showQueryInput={true}
        // The page header's date picker already refreshes; a second button would be
        // a duplicate. Enter in the query bar still submits.
        showSubmitButton={false}
        displayStyle="inPage"
        placeholder="Filter events… (e.g. network.transport:tcp)"
        dataViewPickerComponentProps={dataViewPickerProps}
        onQueryChange={({ query: q }) => {
          // Update SearchBar display only — do not fetch until submitted
          if (q) setQuery(q as Query);
        }}
        onQuerySubmit={({ query: q }) => {
          const committed = (q as Query) ?? query;
          setQuery(committed);
          setSubmittedQuery(committed);
        }}
        onFiltersUpdated={setFilters}
      />

      <EuiSpacer size="s" />

      {/* Labels sit in each control's prepend rather than above it, so the whole strip
          packs into as few rows as the window width allows. */}
      <EuiFlexGroup gutterSize="s" alignItems="center" responsive={false} wrap>
        <EuiFlexItem grow={false} style={{ width: 400 }}>
          <EuiSelect
            compressed
            prepend="Field pair"
            value={presetValue}
            onChange={(e) => onPresetChange(e.target.value)}
            options={[
              ...CONNECTION_FIELD_PRESETS.map((p, i) => ({ value: String(i), text: p.label })),
              { value: CUSTOM_PRESET, text: 'Custom' },
            ]}
            aria-label="Field pair preset"
          />
        </EuiFlexItem>

        <EuiFlexItem grow={false} style={{ width: 260 }}>
          <EuiComboBox
            compressed
            prepend="From"
            singleSelection={{ asPlainText: true }}
            isClearable={false}
            options={fieldOptions}
            selectedOptions={srcField ? [{ label: srcField }] : []}
            onChange={(opts) => setSrcField(opts[0]?.label ?? '')}
            onCreateOption={(value) => setSrcField(value.trim())}
            placeholder="source.ip"
            aria-label="Source field"
          />
        </EuiFlexItem>

        <EuiFlexItem grow={false} style={{ width: 260 }}>
          <EuiComboBox
            compressed
            prepend="To"
            singleSelection={{ asPlainText: true }}
            isClearable={false}
            options={fieldOptions}
            selectedOptions={dstField ? [{ label: dstField }] : []}
            onChange={(opts) => setDstField(opts[0]?.label ?? '')}
            onCreateOption={(value) => setDstField(value.trim())}
            placeholder="destination.ip"
            aria-label="Destination field"
          />
        </EuiFlexItem>

        <EuiFlexItem grow={false} style={{ width: 200 }}>
          <EuiFieldNumber
            compressed
            prepend="Top sources"
            append={
              <EuiIconTip
                type="questionInCircle"
                color="subdued"
                content={`Highest-volume values of the "from" field to expand. Max ${CONNECTIONS_LIMITS.maxSources}.`}
                aria-label="About top sources"
              />
            }
            min={1}
            max={CONNECTIONS_LIMITS.maxSources}
            value={maxSources}
            onChange={(e) => setMaxSources(Number(e.target.value))}
            aria-label="Top sources"
          />
        </EuiFlexItem>

        <EuiFlexItem grow={false} style={{ width: 190 }}>
          <EuiFieldNumber
            compressed
            prepend="Peers each"
            append={
              <EuiIconTip
                type="questionInCircle"
                color="subdued"
                content={`Destinations kept per source. Max ${CONNECTIONS_LIMITS.maxDstPerSource}.`}
                aria-label="About peers per source"
              />
            }
            min={1}
            max={CONNECTIONS_LIMITS.maxDstPerSource}
            value={maxDstPerSource}
            onChange={(e) => setMaxDstPerSource(Number(e.target.value))}
            aria-label="Peers per source"
          />
        </EuiFlexItem>

        <EuiFlexItem grow={false} style={{ width: 190 }}>
          <EuiFieldNumber
            compressed
            prepend="Min sessions"
            min={1}
            value={minSessions}
            onChange={(e) => setMinSessions(Number(e.target.value))}
            aria-label="Minimum sessions"
          />
        </EuiFlexItem>

        <EuiFlexItem grow={false} style={{ width: 300 }}>
          <EuiComboBox
            compressed
            prepend="Group by"
            append={
              <EuiIconTip
                type="questionInCircle"
                color="subdued"
                content="Disambiguate same-IP or same-hostname entities across different contexts (e.g. observer.hostname, network.site). Source nodes are coloured by group value."
                aria-label="About group by"
              />
            }
            singleSelection={{ asPlainText: true }}
            isClearable={true}
            options={fieldOptions}
            selectedOptions={groupField ? [{ label: groupField }] : []}
            onChange={(opts) => setGroupField(opts[0]?.label ?? '')}
            onCreateOption={(value) => setGroupField(value.trim())}
            placeholder="None (optional)"
            aria-label="Group by field"
          />
        </EuiFlexItem>

        {groupField && (
          <EuiFlexItem grow={false} style={{ width: 200 }}>
            <EuiFieldNumber
              compressed
              prepend="Max groups"
              append={
                <EuiIconTip
                  type="questionInCircle"
                  color="subdued"
                  content="Top-K group values retained. Large values may trigger an Elasticsearch circuit-breaker; lower this or reduce sources/peers if you see an error."
                  aria-label="About max groups"
                />
              }
              min={1}
              value={maxGroups}
              onChange={(e) => setMaxGroups(Number(e.target.value))}
              aria-label="Maximum groups"
            />
          </EuiFlexItem>
        )}
      </EuiFlexGroup>

      <EuiSpacer size="s" />

      {groupField && maxGroups * maxSources * maxDstPerSource > 10_000 && (
        <>
          <EuiCallOut
            title="Large aggregation — expect slow queries or Elasticsearch circuit-breaker errors"
            color="warning"
            size="s"
          >
            <p>
              {maxGroups} groups × {maxSources} sources × {maxDstPerSource} peers ={' '}
              {(maxGroups * maxSources * maxDstPerSource).toLocaleString()} potential buckets.
              Lower the limits or narrow the time range before fetching.
            </p>
          </EuiCallOut>
          <EuiSpacer size="s" />
        </>
      )}

      {error && (
        <>
          <EuiCallOut title="Could not build the connections graph" color="danger">
            <p>{error}</p>
          </EuiCallOut>
          <EuiSpacer size="s" />
        </>
      )}

      {bannerNotices.map((notice) => (
        <React.Fragment key={notice.id}>
          <EuiCallOut
            title={notice.title}
            color={notice.color}
            size="s"
            onDismiss={() => dismiss(notice.id)}
            data-test-subj={`connectionsNotice-${notice.id}`}
          >
            <p>{notice.body}</p>
          </EuiCallOut>
          <EuiSpacer size="s" />
        </React.Fragment>
      ))}

      {loading && !displayed && (
        <EuiFlexGroup justifyContent="center" style={{ minHeight: 400 }}>
          <EuiFlexItem grow={false}>
            <EuiLoadingSpinner size="xl" />
            <EuiSpacer size="s" />
            <EuiText size="s" textAlign="center">
              Aggregating {srcField} → {dstField}…
            </EuiText>
          </EuiFlexItem>
        </EuiFlexGroup>
      )}

      {displayed && displayed.graph.nodes.length === 0 && (
        <EuiEmptyPrompt
          iconType="graphApp"
          title={<h2>No connections found</h2>}
          body={
            <p>
              Nothing matched <strong>{srcField}</strong> → <strong>{dstField}</strong> on{' '}
              <strong>{indexPattern ?? 'the default indices'}</strong> in this time range. Check the
              field pair, widen the time range, or lower <strong>Min sessions</strong>.
            </p>
          }
        />
      )}

      {displayed && hasGraph && (
        <MapFrame isFullscreen={isFullscreen}>
          <div
            ref={containerRef}
            data-labels={showLabels ? 'on' : 'off'}
            data-test-subj="connectionsMap"
            role="group"
            tabIndex={0}
            aria-label={`Connections graph with ${nodes.length} nodes.`}
            aria-describedby={mapDescriptionId}
            css={canvasContainerStyles}
          >
            <EuiScreenReaderOnly>
              <div id={mapDescriptionId}>
                Use Tab to move between nodes. Use Arrow keys to move to the nearest connected node
                in that direction. Press Enter or Space to open a node&apos;s details. Press Escape
                to close. Press plus or minus to zoom, and 0 to fit all nodes in view.
              </div>
            </EuiScreenReaderOnly>
            <EuiScreenReaderLive>{screenReaderAnnouncement}</EuiScreenReaderLive>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              nodeTypes={nodeTypes}
              edgeTypes={edgeTypes}
              colorMode={colorMode.toLowerCase() as 'light' | 'dark'}
              onNodesChange={handleNodesChange}
              onEdgesChange={onEdgesChange}
              onNodeClick={handleNodeClick}
              onDoubleClick={(e) => {
                // Double-click on empty canvas clears selection and focus.
                if (e.target instanceof Element && e.target.classList.contains('react-flow__pane'))
                  handleBackgroundReset();
              }}
              zoomOnDoubleClick={false}
              nodesDraggable
              selectNodesOnDrag={false}
              connectionMode={ConnectionMode.Loose}
              nodesConnectable={false}
              // Focus is handled by the node component itself, as in the topology map.
              nodesFocusable={false}
              edgesFocusable={false}
              minZoom={MIN_ZOOM}
              maxZoom={MAX_ZOOM}
              // Skip rendering elements outside the viewport — every element is DOM.
              onlyRenderVisibleElements
              // Whole-pixel positions keep node labels crisp.
              snapToGrid
              snapGrid={SNAP_GRID}
              proOptions={{ hideAttribution: true }}
            >
              <Background />
              <Panel position="top-left" css={toolbarStyles}>
                <MapToolbar
                  onResetLayout={handleResetLayout}
                  isFullscreen={isFullscreen}
                  onToggleFullscreen={toggleFullscreen}
                  legend={
                    <>
                      <EuiText size="s" color="subdued">
                        {formatCount(displayed.graph.nodes.length)} nodes ·{' '}
                        {formatCount(displayed.graph.links.length)} connections ·{' '}
                        {displayed.graph.took}ms
                      </EuiText>
                      <EuiSpacer size="s" />
                      <EuiFlexGroup gutterSize="xs" alignItems="center" responsive={false} wrap>
                        {groupColorMap.size > 0
                          ? // Group-coloured legend: one badge per group value + destination
                            [...groupColorMap.entries()]
                              .map(([g, color]) => (
                                <EuiFlexItem grow={false} key={g}>
                                  <EuiBadge color={color}>{g}</EuiBadge>
                                </EuiFlexItem>
                              ))
                              .concat(
                                <EuiFlexItem grow={false} key="destination">
                                  <EuiBadge color={CONNECTION_ROLE_COLORS.destination}>
                                    destination
                                  </EuiBadge>
                                </EuiFlexItem>
                              )
                          : // Standard role legend
                            (['source', 'both', 'destination'] as const).map((role) => (
                              <EuiFlexItem grow={false} key={role}>
                                <EuiBadge color={CONNECTION_ROLE_COLORS[role]}>{role}</EuiBadge>
                              </EuiFlexItem>
                            ))}
                      </EuiFlexGroup>
                      <EuiSpacer size="s" />
                      <EuiText size="xs" color="subdued">
                        Circle size and line width scale with session count.
                      </EuiText>
                    </>
                  }
                  settings={
                    <EuiSwitch
                      compressed
                      label="Show labels"
                      checked={showLabels}
                      onChange={(e) => setShowLabels(e.target.checked)}
                    />
                  }
                  notices={
                    dismissedNotices.length > 0 ? (
                      <EuiFlexGroup direction="column" gutterSize="s">
                        {dismissedNotices.map((notice) => (
                          <EuiFlexItem key={notice.id}>
                            <EuiText size="s">
                              <strong>{notice.title}</strong>
                              <p>{notice.body}</p>
                            </EuiText>
                          </EuiFlexItem>
                        ))}
                      </EuiFlexGroup>
                    ) : undefined
                  }
                />
              </Panel>
              {(loading || focusNodeId || hiddenNodes.size > 0) && (
                // State of the view, kept on the map so it costs no height above it.
                <Panel position="top-center" css={overlayStyles}>
                  <EuiFlexGroup alignItems="center" gutterSize="s" responsive={false}>
                    {loading && (
                      // Refetches keep the current graph on screen, so this is the only
                      // signal that a control change is in flight.
                      <EuiFlexItem grow={false}>
                        <EuiLoadingSpinner size="s" />
                      </EuiFlexItem>
                    )}
                    {focusNodeId && (
                      <EuiFlexItem grow={false}>
                        <EuiBadge
                          color="accent"
                          iconType="cross"
                          iconSide="right"
                          iconOnClick={() => setFocusNodeId(null)}
                          iconOnClickAriaLabel="Clear focus"
                        >
                          Focused: {focusNodeId}
                        </EuiBadge>
                      </EuiFlexItem>
                    )}
                    {hiddenNodes.size > 0 && (
                      <EuiFlexItem grow={false}>
                        <EuiBadge
                          color="default"
                          iconType="cross"
                          iconSide="right"
                          iconOnClick={() => setHiddenNodes(new Set())}
                          iconOnClickAriaLabel="Show hidden nodes"
                        >
                          {hiddenNodes.size} hidden
                        </EuiBadge>
                      </EuiFlexItem>
                    )}
                  </EuiFlexGroup>
                </Panel>
              )}
            </ReactFlow>
          </div>
        </MapFrame>
      )}

      {selectedNode && graph && (
        <ConnectionNodeFlyout
          node={selectedNode}
          graph={graph}
          srcField={srcField}
          dstField={dstField}
          isHidden={hiddenNodes.has(selectedNode.id)}
          isFocused={focusNodeId === selectedNode.id}
          onClose={() => setSelectedNodeId(null)}
          onToggleHide={toggleHide}
          onToggleFocus={toggleFocus}
          onAddFilter={handleAddFilter}
          getSecurityUrl={getSecurityUrl}
        />
      )}

      {showInspect && (
        <InspectFlyout
          title={`${srcField} → ${dstField}${groupField ? ` (grouped by ${groupField})` : ''}`}
          onClose={() => setShowInspect(false)}
          tabs={
            [
              {
                id: 'request',
                name: 'Request',
                // null means loading; with no graph (e.g. the fetch failed) there is nothing to wait for.
                content: graph ? graph._debug?.request ?? {} : error ? {} : null,
              },
              {
                id: 'response',
                name: 'Response',
                content: debugResponse,
              },
              {
                id: 'graph',
                name: 'Graph',
                content: displayed
                  ? serializeConnectionsGraph(displayed.graph, {
                      srcField,
                      dstField,
                      groupField: groupField || undefined,
                      index: indexPattern,
                      from,
                      to,
                      kql: kql || undefined,
                    })
                  : {},
              },
            ] as InspectTab[]
          }
        />
      )}
    </div>
  );
};

export const ConnectionsView: React.FC<Props> = (props) => (
  <ReactFlowProvider>
    <HighlightedNodeProvider>
      <ConnectionsViewInner {...props} />
    </HighlightedNodeProvider>
  </ReactFlowProvider>
);
