/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { Filter } from '@kbn/es-query';
import { CONNECTIONS_DEFAULTS } from '../../common/constants';

/**
 * Everything the URL can carry. Each piece arrives from an editable address bar, so
 * every `sanitize*` below accepts `unknown` and always returns a complete, valid value.
 */

export type ViewMode = 'overview' | 'topology' | 'geo' | 'connections' | 'devices' | 'management' | 'setup';
export const VIEW_MODES: readonly ViewMode[] = [
  'overview',
  'topology',
  'geo',
  'connections',
  'devices',
  'management',
  'setup',
] as const;

export interface MapViewport {
  x: number;
  y: number;
  zoom: number;
}

type Raw = Record<string, unknown>;

const asRecord = (raw: unknown): Raw =>
  typeof raw === 'object' && raw !== null && !Array.isArray(raw) ? (raw as Raw) : {};

const asString = (value: unknown, fallback = ''): string =>
  typeof value === 'string' ? value : fallback;

const asOptionalString = (value: unknown): string | undefined =>
  typeof value === 'string' && value !== '' ? value : undefined;

const asBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === 'boolean' ? value : fallback;

const asInt = (value: unknown, fallback: number, min = 0): number =>
  typeof value === 'number' && Number.isFinite(value) ? Math.max(min, Math.round(value)) : fallback;

const asStringList = (value: unknown): string[] =>
  Array.isArray(value) ? value.filter((v): v is string => typeof v === 'string') : [];

const asFilters = (value: unknown): Filter[] =>
  Array.isArray(value)
    ? value.filter(
        (f): f is Filter => typeof f === 'object' && f !== null && typeof asRecord(f).meta === 'object'
      )
    : [];

export const roundViewport = ({ x, y, zoom }: MapViewport): MapViewport => ({
  x: Math.round(x),
  y: Math.round(y),
  zoom: Math.round(zoom * 100) / 100,
});

export const sanitizeViewport = (value: unknown): MapViewport | null => {
  const { x, y, zoom } = asRecord(value);
  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof zoom !== 'number' ||
    ![x, y, zoom].every(Number.isFinite) ||
    zoom <= 0
  ) {
    return null;
  }
  return { x, y, zoom };
};

/** True when two viewports are visually indistinguishable (sub-pixel / sub-percent). */
export const isSameViewport = (a: MapViewport, b: MapViewport): boolean =>
  Math.abs(a.x - b.x) < 1 && Math.abs(a.y - b.y) < 1 && Math.abs(a.zoom - b.zoom) < 0.01;

// ---- `_g`: global state, shared by every tab ----

export interface GlobalUrlState {
  time: { from: string; to: string };
  refreshInterval: { pause: boolean; value: number };
}

export const sanitizeGlobalState = (raw: unknown): GlobalUrlState => {
  const { time, refreshInterval } = asRecord(raw);
  const { from, to } = asRecord(time);
  const { pause, value } = asRecord(refreshInterval);
  return {
    time: { from: asString(from, 'now-15m') || 'now-15m', to: asString(to, 'now') || 'now' },
    refreshInterval: { pause: asBoolean(pause, false), value: asInt(value, 30000, 1000) },
  };
};

// ---- `_a`: app state — tab and scope, plus the active tab's own slice ----

export interface AppUrlState {
  tab: ViewMode;
  site?: string;
  cidr?: string;
}

export const sanitizeAppState = (raw: unknown): AppUrlState => {
  const { tab, site, cidr } = asRecord(raw);
  return {
    tab: VIEW_MODES.find((m) => m === tab) ?? 'overview',
    site: asOptionalString(site),
    cidr: asOptionalString(cidr),
  };
};

export type ManagementSection = 'locations';
export const MANAGEMENT_SECTIONS: readonly ManagementSection[] = ['locations'] as const;

export interface ManagementUrlState {
  section: ManagementSection;
}

export const sanitizeManagementState = (raw: unknown): ManagementUrlState => {
  const { section } = asRecord(raw);
  return { section: MANAGEMENT_SECTIONS.find((s) => s === section) ?? 'locations' };
};

export interface TopologyUrlState {
  hiddenTypes: string[];
  selectedDeviceId: string | null;
  viewport: MapViewport | null;
}

export const sanitizeTopologyState = (raw: unknown): TopologyUrlState => {
  const { hiddenTypes, selectedDeviceId, viewport } = asRecord(raw);
  return {
    hiddenTypes: asStringList(hiddenTypes),
    selectedDeviceId: asOptionalString(selectedDeviceId) ?? null,
    viewport: sanitizeViewport(viewport),
  };
};

/** The search-bar half shared by the Connections and Devices tabs. */
export interface SearchUrlState {
  dataViewId: string | null;
  /** The *submitted* KQL; what the operator is still typing is not state. */
  kql: string;
  filters: Filter[];
}

const sanitizeSearch = (raw: Raw): SearchUrlState => ({
  dataViewId: asOptionalString(raw.dataViewId) ?? null,
  kql: asString(raw.kql),
  filters: asFilters(raw.filters),
});

export interface ConnectionsUrlState extends SearchUrlState {
  srcField: string;
  dstField: string;
  groupField: string;
  maxSources: number;
  maxDstPerSource: number;
  minSessions: number;
  maxGroups: number;
  focusNodeId: string | null;
  hiddenNodes: string[];
  selectedNodeId: string | null;
  showLabels: boolean;
  viewport: MapViewport | null;
}

export const sanitizeConnectionsState = (raw: unknown): ConnectionsUrlState => {
  const r = asRecord(raw);
  return {
    ...sanitizeSearch(r),
    srcField: asOptionalString(r.srcField) ?? CONNECTIONS_DEFAULTS.srcField,
    dstField: asOptionalString(r.dstField) ?? CONNECTIONS_DEFAULTS.dstField,
    groupField: asString(r.groupField),
    maxSources: asInt(r.maxSources, CONNECTIONS_DEFAULTS.maxSources, 1),
    maxDstPerSource: asInt(r.maxDstPerSource, CONNECTIONS_DEFAULTS.maxDstPerSource, 1),
    minSessions: asInt(r.minSessions, CONNECTIONS_DEFAULTS.minSessions, 1),
    maxGroups: asInt(r.maxGroups, CONNECTIONS_DEFAULTS.maxGroups, 1),
    focusNodeId: asOptionalString(r.focusNodeId) ?? null,
    hiddenNodes: asStringList(r.hiddenNodes),
    selectedNodeId: asOptionalString(r.selectedNodeId) ?? null,
    showLabels: asBoolean(r.showLabels, true),
    viewport: sanitizeViewport(r.viewport),
  };
};

export interface DevicesUrlState extends SearchUrlState {
  page: number;
  pageSize: number;
}

const PAGE_SIZES = [25, 50, 100];

export const sanitizeDevicesState = (raw: unknown): DevicesUrlState => {
  const r = asRecord(raw);
  const pageSize = asInt(r.pageSize, 25, 1);
  return {
    ...sanitizeSearch(r),
    page: asInt(r.page, 0),
    pageSize: PAGE_SIZES.includes(pageSize) ? pageSize : 25,
  };
};
