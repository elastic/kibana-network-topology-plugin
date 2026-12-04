/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useCallback } from 'react';
import { useReactFlow } from '@xyflow/react';
import { FIT_VIEW_OPTIONS } from '../utils/fit_viewport';

export { FIT_VIEW_OPTIONS };

/** React Flow's `fitView`, bound to FIT_VIEW_OPTIONS. Identity is stable across renders. */
export const useFitView = (): (() => Promise<boolean>) => {
  const { fitView } = useReactFlow();
  return useCallback(() => fitView(FIT_VIEW_OPTIONS), [fitView]);
};
