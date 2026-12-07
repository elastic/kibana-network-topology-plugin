/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import { useEffect, useMemo, useState } from 'react';
import type { Query } from '@kbn/es-query';

/**
 * The search bar's two query states: what is being typed (`query`, display only) and
 * what was submitted (`submittedQuery`, from the URL, drives fetching). A submitted
 * query that changes from outside — back/forward — replaces whatever was being typed.
 */
export const useQueryDraft = (kql: string) => {
  const submittedQuery = useMemo<Query>(() => ({ language: 'kuery', query: kql }), [kql]);
  const [query, setQuery] = useState<Query>(submittedQuery);
  useEffect(() => setQuery(submittedQuery), [submittedQuery]);
  return { query, setQuery, submittedQuery };
};
