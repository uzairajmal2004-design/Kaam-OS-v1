'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';
import {
  IconAlert,
  IconBriefcase,
  IconCheckCircle,
  IconClipboard,
  IconGrid,
  IconList,
  IconRefresh,
  IconSend,
  IconSettings,
  IconSparkles,
  IconStorefront,
  IconTag,
  IconX,
} from '@/components/Icons';
import { formatPktDateTime } from '@/lib/ravaluxe/calculations';
import type { ApiResult, RavaluxeBootstrap } from '@/lib/ravaluxe/types';
import AdsTab from './AdsTab';
import ContentTab from './ContentTab';
import DashboardTab from './DashboardTab';
import OrderFormModal from './OrderFormModal';
import OrdersTab from './OrdersTab';
import ProductFormModal from './ProductFormModal';
import ProductsTab from './ProductsTab';
import PurchasesTab from './PurchasesTab';
import ReportsTab from './ReportsTab';
import SettingsTab from './SettingsTab';
import SourcingTab from './SourcingTab';
import {
  RavaluxeContext,
  type NotifyKind,
  type OrderFormOptions,
  type ProductFormOptions,
  type RavaluxeContextValue,
  type TabKey,
} from './shared';

const TABS: { key: TabKey; label: string; icon: ReactNode }[] = [
  { key: 'dashboard', label: 'Dashboard', icon: <IconGrid /> },
  { key: 'orders', label: 'Orders', icon: <IconClipboard /> },
  { key: 'products', label: 'Products', icon: <IconStorefront /> },
  { key: 'sourcing', label: 'Sourcing', icon: <IconTag /> },
  { key: 'purchases', label: 'Purchases', icon: <IconBriefcase /> },
  { key: 'content', label: 'Content', icon: <IconSparkles /> },
  { key: 'ads', label: 'Ads', icon: <IconSend /> },
  { key: 'reports', label: 'Reports', icon: <IconList /> },
  { key: 'settings', label: 'Settings', icon: <IconSettings /> },
];

type ToastState = {
  id: number;
  kind: NotifyKind;
  text: string;
};

async function parseApiResult(response: Response): Promise<ApiResult> {
  try {
    const payload: unknown = await response.json();
    if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
      const record = payload as Record<string, unknown>;
      if (record.ok === true) {
        const result: ApiResult = {
          ok: true,
          message: typeof record.message === 'string' && record.message.trim() ? record.message : 'Kaam ho gaya.',
        };
        if (record.data && typeof record.data === 'object' && !Array.isArray(record.data)) {
          result.data = record.data as Record<string, unknown>;
        }
        return result;
      }
      if (record.ok === false) {
        return {
          ok: false,
          error:
            typeof record.error === 'string' && record.error.trim()
              ? record.error
              : 'Request mukammal nahi hui. Dobara try karein.',
          ...(record.needsSetup === true ? { needsSetup: true } : {}),
        };
      }
    }
  } catch {
    // Non-JSON response; fall through to the generic message.
  }
  if (response.status === 401) {
    return { ok: false, error: 'Session khatam ho gaya. Dobara login karein.' };
  }
  return {
    ok: false,
    error: `Request fail ho gayi (${response.status}). Dobara try karein.`,
  };
}

export default function RavaluxeWorkspace({
  initialData,
  initialTab = 'dashboard',
}: {
  initialData: RavaluxeBootstrap;
  initialTab?: TabKey;
}) {
  const [data, setData] = useState<RavaluxeBootstrap>(initialData);
  const [tab, setTabState] = useState<TabKey>(initialTab);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [toast, setToast] = useState<ToastState | null>(null);
  const [orderFormOptions, setOrderFormOptions] = useState<OrderFormOptions | null>(null);
  const [productFormOptions, setProductFormOptions] = useState<ProductFormOptions | null>(null);
  const toastTimer = useRef<number | null>(null);

  useEffect(() => {
    return () => {
      if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    };
  }, []);

  function notify(kind: NotifyKind, text: string) {
    setToast({ id: Date.now(), kind, text });
    if (toastTimer.current !== null) window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(
      () => setToast(null),
      kind === 'error' ? 7500 : 4200,
    );
  }

  function setTab(next: TabKey) {
    setTabState(next);
    if (typeof window !== 'undefined') window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function refresh(silent = false): Promise<void> {
    if (!silent) setBusyAction('refresh');
    try {
      const response = await fetch('/api/ravaluxe', { cache: 'no-store' });
      if (!response.ok) {
        const failure = await parseApiResult(response);
        notify('error', failure.ok ? 'Ravaluxe data refresh nahi hua.' : failure.error);
        return;
      }
      const payload: unknown = await response.json();
      if (
        !payload ||
        typeof payload !== 'object' ||
        Array.isArray(payload) ||
        (payload as { ok?: unknown }).ok !== true ||
        !(payload as { data?: unknown }).data ||
        typeof (payload as { data?: unknown }).data !== 'object'
      ) {
        notify('error', 'Ravaluxe data refresh nahi hua. Response sahi nahi tha.');
        return;
      }
      setData((payload as { data: RavaluxeBootstrap }).data);
    } catch {
      notify('error', 'Ravaluxe data load nahi ho saka. Internet aur server check karein.');
    } finally {
      if (!silent) setBusyAction((prev) => (prev === 'refresh' ? null : prev));
    }
  }

  async function runAction(
    action: string,
    payload: Record<string, unknown> = {},
    successText?: string,
  ): Promise<ApiResult> {
    setBusyAction(action);
    try {
      const response = await fetch('/api/ravaluxe', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action, payload }),
        cache: 'no-store',
      });
      const result = await parseApiResult(response);
      if (result.ok) {
        notify('success', successText ?? result.message);
        await refresh(true);
      } else {
        notify('error', result.error);
      }
      return result;
    } catch {
      const failure: ApiResult = {
        ok: false,
        error: 'Server se rabta nahi ho raha. Internet check karein aur dobara try karein.',
      };
      notify('error', failure.error);
      return failure;
    } finally {
      setBusyAction((prev) => (prev === action ? null : prev));
    }
  }

  async function runUpload(form: FormData, successText?: string): Promise<ApiResult> {
    setBusyAction('upload_media');
    try {
      const response = await fetch('/api/ravaluxe/upload', {
        method: 'POST',
        body: form,
        cache: 'no-store',
      });
      const result = await parseApiResult(response);
      if (result.ok) {
        notify('success', successText ?? result.message);
        await refresh(true);
      } else {
        notify('error', result.error);
      }
      return result;
    } catch {
      const failure: ApiResult = {
        ok: false,
        error: 'Upload fail ho gaya. Internet check karein aur dobara try karein.',
      };
      notify('error', failure.error);
      return failure;
    } finally {
      setBusyAction((prev) => (prev === 'upload_media' ? null : prev));
    }
  }

  function openOrderForm(options: OrderFormOptions = {}) {
    setOrderFormOptions(options);
  }

  function openProductForm(options: ProductFormOptions = {}) {
    setProductFormOptions(options);
  }

  const contextValue: RavaluxeContextValue = {
    data,
    tab,
    setTab,
    busyAction,
    runAction,
    runUpload,
    refresh,
    notify,
    openOrderForm,
    openProductForm,
  };

  const refreshing = busyAction === 'refresh';

  return (
    <RavaluxeContext.Provider value={contextValue}>
      <div className="rl-workspace">
        <div className="rl-topbar">
          <div className="rl-topbar-title">
            <span className="rl-logo" aria-hidden="true">
              <IconStorefront />
            </span>
            <div>
              <strong>Ravaluxe Watch Business</strong>
              <span>Orders · stock · sourcing · content · ads · profit</span>
            </div>
          </div>
          <div className="rl-topbar-actions">
            <span className="rl-updated">Updated {formatPktDateTime(data.generatedAt)}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void refresh()}
              disabled={busyAction !== null}
            >
              {refreshing ? <span className="spinner" /> : <IconRefresh />}
              Refresh
            </button>
          </div>
        </div>

        <nav className="rl-tabs" aria-label="Ravaluxe sections">
          {TABS.map((item) => (
            <button
              key={item.key}
              type="button"
              className={`rl-tab-btn ${tab === item.key ? 'rl-tab-btn-active' : ''}`.trim()}
              aria-current={tab === item.key ? 'page' : undefined}
              onClick={() => setTab(item.key)}
            >
              {item.icon}
              <span>{item.label}</span>
            </button>
          ))}
        </nav>

        <div className="rl-tab-body">
          {tab === 'dashboard' ? <DashboardTab /> : null}
          {tab === 'orders' ? <OrdersTab /> : null}
          {tab === 'products' ? <ProductsTab /> : null}
          {tab === 'sourcing' ? <SourcingTab /> : null}
          {tab === 'purchases' ? <PurchasesTab /> : null}
          {tab === 'content' ? <ContentTab /> : null}
          {tab === 'ads' ? <AdsTab /> : null}
          {tab === 'reports' ? <ReportsTab /> : null}
          {tab === 'settings' ? <SettingsTab /> : null}
        </div>

        {orderFormOptions !== null ? (
          <OrderFormModal options={orderFormOptions} onClose={() => setOrderFormOptions(null)} />
        ) : null}
        {productFormOptions !== null ? (
          <ProductFormModal options={productFormOptions} onClose={() => setProductFormOptions(null)} />
        ) : null}

        {toast ? (
          <div
            key={toast.id}
            className={`rl-toast rl-toast-${toast.kind}`}
            role={toast.kind === 'error' ? 'alert' : 'status'}
            aria-live={toast.kind === 'error' ? 'assertive' : 'polite'}
          >
            <span className="rl-toast-icon" aria-hidden="true">
              {toast.kind === 'success' ? <IconCheckCircle /> : toast.kind === 'error' ? <IconAlert /> : <IconClipboard />}
            </span>
            <span className="rl-toast-text">{toast.text}</span>
            <button
              type="button"
              className="rl-toast-close"
              onClick={() => setToast(null)}
              aria-label="Message band karein"
            >
              <IconX />
            </button>
          </div>
        ) : null}
      </div>
    </RavaluxeContext.Provider>
  );
}
