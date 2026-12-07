/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useEffect, useState, useCallback } from 'react';
import type { DataView, DataViewListItem } from '@kbn/data-views-plugin/public';
import type { DataPublicPluginStart } from '@kbn/data-plugin/public';
import type { CoreStart } from '@kbn/core/public';
import { useKibana } from '@kbn/kibana-react-plugin/public';

type KibanaServices = CoreStart & { data: DataPublicPluginStart };

interface Options {
  /** The data view the URL asks for; the default one is used when absent or gone. */
  dataViewId: string | null;
  /** Called when the operator picks one, and (replace) when the default is resolved. */
  onDataViewChange: (id: string, options?: { replace: boolean }) => void;
}

export function useDataViewSelector({ dataViewId, onDataViewChange }: Options) {
  const { services } = useKibana<KibanaServices>();
  const dataViews = services.data.dataViews;

  const [savedDataViews, setSavedDataViews] = useState<DataViewListItem[]>([]);
  const [selectedDataView, setSelectedDataView] = useState<DataView | undefined>();
  // True until the first resolution settles, so callers can hold their first fetch
  // rather than fetch twice (once against no data view, once against the real one).
  const [isResolving, setIsResolving] = useState(true);

  useEffect(() => {
    let cancelled = false;
    dataViews.getIdsWithTitle().then((items) => {
      if (!cancelled) setSavedDataViews(items);
    });
    return () => {
      cancelled = true;
    };
  }, [dataViews]);

  // Resolves the URL's data view, falling back to the default when it is absent or
  // can no longer be loaded (deleted, or a link from a space without it).
  useEffect(() => {
    if (dataViewId && selectedDataView?.id === dataViewId) return;
    let cancelled = false;

    const resolve = async () => {
      const requested = dataViewId ? await dataViews.get(dataViewId).catch(() => null) : null;
      const resolved =
        requested ?? (await dataViews.getDefaultDataView({ displayErrors: false }).catch(() => null));
      if (cancelled) return;
      if (resolved) {
        setSelectedDataView(resolved);
        // Make the link explicit, so it does not depend on the reader's default.
        if (resolved.id && resolved.id !== dataViewId) {
          onDataViewChange(resolved.id, { replace: true });
        }
      }
      setIsResolving(false);
    };

    void resolve();
    return () => {
      cancelled = true;
    };
  }, [dataViews, dataViewId, selectedDataView?.id, onDataViewChange]);

  // Called by the DataViewPicker when the user selects a different data view
  const onChangeDataView = useCallback((newId: string) => onDataViewChange(newId), [onDataViewChange]);

  return { selectedDataView, savedDataViews, onChangeDataView, isResolving };
}
