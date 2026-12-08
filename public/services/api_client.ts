/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import type { HttpSetup } from '@kbn/core/public';
import { API_ROUTES } from '../../common';
import type {
  SitesResponse,
  SegmentsResponse,
  TopologyResponse,
  DevicesResponse,
  DeviceDetailResponse,
  SetupHealthResponse,
  ConnectionsGraph,
  ConnectionsRequest,
  GeoResponse,
  LocationEntry,
  LocationsResponse,
} from '../../common';

export class ApiClient {
  constructor(private http: HttpSetup) {}

  async fetchSites(params: { from?: string; to?: string } = {}): Promise<SitesResponse> {
    return this.http.get(API_ROUTES.SITES, { query: { from: 'now-15m', to: 'now', ...params } });
  }

  async fetchSegments(
    params: { from?: string; to?: string; site?: string } = {}
  ): Promise<SegmentsResponse> {
    return this.http.get(API_ROUTES.SEGMENTS, { query: { from: 'now-15m', to: 'now', ...params } });
  }

  async fetchTopology(params: {
    site?: string;
    building?: string;
    role?: string;
    cidr?: string;
    from?: string;
    to?: string;
    debug?: boolean;
  }): Promise<TopologyResponse> {
    return this.http.get(API_ROUTES.TOPOLOGY, {
      query: { from: 'now-30m', to: 'now', ...params },
    });
  }

  async fetchDevices(params: {
    site?: string;
    page?: number;
    pageSize?: number;
    kql?: string;
    filters?: string;
    from?: string;
    to?: string;
    index?: string;
  }): Promise<DevicesResponse> {
    return this.http.get(API_ROUTES.DEVICES, {
      query: {
        from: 'now-15m',
        to: 'now',
        page: 0,
        pageSize: 50,
        sortField: 'host.name',
        sortOrder: 'asc',
        ...params,
      },
    });
  }

  async fetchDeviceDetail(
    deviceId: string,
    params: { from?: string; to?: string } = {}
  ): Promise<DeviceDetailResponse> {
    return this.http.get(`${API_ROUTES.DEVICE_DETAIL}/${encodeURIComponent(deviceId)}`, {
      query: { from: 'now-1h', to: 'now', ...params },
    });
  }

  /**
   * Server-shaped relationship graph between two aggregatable fields. Sizes are
   * clamped server-side, so passing large values is safe.
   */
  async fetchConnections(params: Partial<ConnectionsRequest>): Promise<ConnectionsGraph> {
    return this.http.get(API_ROUTES.CONNECTIONS, {
      query: { from: 'now-1h', to: 'now', ...params },
    });
  }

  async checkSetupHealth(): Promise<SetupHealthResponse> {
    return this.http.get(API_ROUTES.SETUP_HEALTH);
  }

  async fetchGeo(params: {
    site?: string;
    from?: string;
    to?: string;
    index?: string;
  }): Promise<GeoResponse> {
    return this.http.get(API_ROUTES.GEO, { query: { from: 'now-30m', to: 'now', ...params } });
  }

  async fetchLocations(): Promise<LocationsResponse> {
    return this.http.get(API_ROUTES.GEO_LOCATIONS);
  }

  /** Upserts site and device locations by (kind, name); also used for bulk loads. */
  async saveLocations(entries: LocationEntry[]): Promise<{ updated: number }> {
    return this.http.put(API_ROUTES.GEO_LOCATIONS, { body: JSON.stringify({ entries }) });
  }

  async deleteLocation(kind: LocationEntry['kind'], name: string): Promise<void> {
    await this.http.delete(API_ROUTES.GEO_LOCATIONS, { query: { kind, name } });
  }
}
