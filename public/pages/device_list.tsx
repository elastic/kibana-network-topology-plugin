/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { useEffect, useState, useCallback } from 'react';
import {
  EuiBasicTable,
  EuiHealth,
  EuiSpacer,
  EuiFlexGroup,
  EuiFlexItem,
  EuiCallOut,
  EuiText,
} from '@elastic/eui';
import type { Query } from '@kbn/es-query';
import type { DataPublicPluginStart } from '@kbn/data-plugin/public';
import type { UnifiedSearchPublicPluginStart } from '@kbn/unified-search-plugin/public';
import { useKibana } from '@kbn/kibana-react-plugin/public';
import type { CoreStart } from '@kbn/core/public';
import { useApi } from '../hooks/use_api';
import { useDataViewSelector } from '../hooks/use_data_view_selector';
import { useQueryDraft } from '../hooks/use_query_draft';
import { useUrlState } from '../hooks/use_url_state';
import { sanitizeDevicesState } from '../utils/url_state';
import type { NetworkDevice } from '../../common';
import { STATUS_EUI_COLORS } from '../../common';

interface Props {
  site?: string;
  from: string;
  to: string;
  refreshKey: number;
}

type KibanaServices = CoreStart & {
  data: DataPublicPluginStart;
  unifiedSearch: UnifiedSearchPublicPluginStart;
};

export const DeviceListView: React.FC<Props> = ({ site, from, to, refreshKey }) => {
  const api = useApi();
  const { services } = useKibana<KibanaServices>();
  const SearchBar = services.unifiedSearch.ui.SearchBar;
  const [{ dataViewId, kql, filters, page, pageSize }, updateState] = useUrlState(
    '_a',
    sanitizeDevicesState
  );
  const { selectedDataView, savedDataViews, onChangeDataView, isResolving } = useDataViewSelector({
    dataViewId,
    onDataViewChange: useCallback(
      (id: string, options?: { replace: boolean }) =>
        updateState(options?.replace ? { dataViewId: id } : { dataViewId: id, page: 0 }, options),
      [updateState]
    ),
  });
  const { query, setQuery, submittedQuery } = useQueryDraft(kql);

  const [devices, setDevices] = useState<NetworkDevice[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    // Wait for the data view so the first fetch is against the right index.
    if (isResolving) return;
    setLoading(true);
    try {
      const kqlString = typeof submittedQuery.query === 'string' ? submittedQuery.query : '';
      const r = await api.fetchDevices({
        site,
        page,
        pageSize,
        kql: kqlString || undefined,
        filters: filters.length > 0 ? JSON.stringify(filters) : undefined,
        from,
        to,
        index: selectedDataView?.getIndexPattern(),
      });
      setDevices(r.devices);
      setTotal(r.total);
      setError(null);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setLoading(false);
    }
  }, [api, site, page, pageSize, submittedQuery, filters, from, to, selectedDataView, isResolving]);

  useEffect(() => {
    fetchData();
  }, [fetchData, refreshKey]);

  if (error)
    return (
      <EuiCallOut title="Error" color="danger">
        <p>{error}</p>
      </EuiCallOut>
    );

  const dataViewPickerProps = {
    trigger: {
      label: selectedDataView?.getName() ?? 'Select data view',
      title: selectedDataView?.getIndexPattern() ?? '',
    },
    currentDataViewId: selectedDataView?.id,
    savedDataViews,
    onChangeDataView,
  };

  return (
    <div style={{ alignSelf: 'flex-start', width: '100%' }}>
      <EuiFlexGroup>
        <EuiFlexItem>
          <SearchBar
            appName="networkTopology"
            useDefaultBehaviors={false}
            indexPatterns={selectedDataView ? [selectedDataView] : []}
            query={query}
            filters={filters}
            showDatePicker={false}
            showFilterBar={true}
            showQueryInput={true}
            showSubmitButton={true}
            displayStyle="inPage"
            placeholder="Search devices… (e.g. host.name:router-1 or observer.vendor:Cisco)"
            dataViewPickerComponentProps={dataViewPickerProps}
            onQueryChange={({ query: q }) => {
              // Update SearchBar display only — do not fetch until submitted
              if (q) setQuery(q as Query);
            }}
            onQuerySubmit={({ query: q }) => {
              const committed = (q as Query) ?? query;
              setQuery(committed);
              if (typeof committed.query === 'string') {
                updateState({ kql: committed.query, page: 0 });
              }
            }}
            onFiltersUpdated={(f) => updateState({ filters: f, page: 0 })}
          />
        </EuiFlexItem>
      </EuiFlexGroup>
      <EuiSpacer size="m" />
      <EuiBasicTable
        items={devices}
        loading={loading}
        columns={[
          {
            field: 'status',
            name: 'Status',
            width: '80px',
            render: (s: string) => (
              <EuiHealth color={STATUS_EUI_COLORS[s] || 'subdued'}>{s}</EuiHealth>
            ),
          },
          { field: 'name', name: 'Hostname', sortable: true },
          { field: 'ip', name: 'IP Address' },
          { field: 'type', name: 'Type' },
          { field: 'vendor', name: 'Vendor' },
          { field: 'site', name: 'Site' },
          { field: 'interfaceCount', name: 'Interfaces', width: '100px' },
          {
            field: 'downInterfaceCount',
            name: 'Down',
            width: '80px',
            render: (c: number) => (
              <EuiText size="s" color={c > 0 ? 'danger' : 'default'}>
                {c}
              </EuiText>
            ),
          },
        ]}
        pagination={{
          pageIndex: page,
          pageSize,
          totalItemCount: total,
          pageSizeOptions: [25, 50, 100],
        }}
        onChange={({ page: p }: any) => {
          if (p) updateState({ page: p.index, pageSize: p.size });
        }}
      />
    </div>
  );
};
