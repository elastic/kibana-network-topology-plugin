/*
 * Copyright Elasticsearch B.V. and/or licensed to Elasticsearch B.V. under one
 * or more contributor license agreements. Licensed under the Elastic License
 * 2.0; you may not use this file except in compliance with the Elastic License
 * 2.0.
 */

import React, { createContext, useContext } from 'react';
import type { PropsWithChildren } from 'react';
import { createPortal } from 'react-dom';

/**
 * A slot in the page header (beside the breadcrumbs) that views can render actions
 * into. Lets a view own an action's state — e.g. Inspect and its flyout — while the
 * button sits in the header, where it stays visible whether or not the view has data.
 */
const HeaderActionsContext = createContext<HTMLElement | null>(null);

interface ProviderProps {
  /** The element actions are portalled into; null until the slot has mounted. */
  slot: HTMLElement | null;
}

export const HeaderActionsProvider: React.FC<PropsWithChildren<ProviderProps>> = ({
  slot,
  children,
}) => <HeaderActionsContext.Provider value={slot}>{children}</HeaderActionsContext.Provider>;

/** Renders its children into the header slot; renders nothing until the slot exists. */
export const HeaderActions: React.FC<PropsWithChildren> = ({ children }) => {
  const slot = useContext(HeaderActionsContext);
  return slot ? createPortal(children, slot) : null;
};
