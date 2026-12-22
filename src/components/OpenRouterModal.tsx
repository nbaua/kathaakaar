import React, { useEffect, useMemo, useState } from 'react';
import { Check, KeyRound, Loader2, RefreshCw, Search, Trash2, X } from 'lucide-react';
import { api } from '../api';
import type { GeminiConfigState, OpenRouterConfigState, OpenRouterModelOption } from '../types';
import { ConfirmDialog } from './ConfirmDialog';

interface OpenRouterModalProps {
  config: OpenRouterConfigState;
  onConfigUpdated: (config: OpenRouterConfigState) => void;
  onClose: () => void;
}

function formatContext(length?: number): string | null {
  if (!length || !Number.isFinite(length)) return null;
  if (length >= 1_000_000) return `${(length / 1_000_000).toFixed(1)}M ctx`;
  if (length >= 1_000) return `${Math.round(length / 1_000)}k ctx`;
  return `${length} ctx`;
}

export function OpenRouterModal({ config, onConfigUpdated, onClose }: OpenRouterModalProps) {
  const [activeProvider, setActiveProvider] = useState<'gemini' | 'openrouter'>('gemini');
  const [apiKeyInput, setApiKeyInput] = useState('');
  const [geminiConfig, setGeminiConfig] = useState<GeminiConfigState>({
    connected: false,
    source: 'none',
    maskedKey: null,
  });
  const [geminiKeyInput, setGeminiKeyInput] = useState('');
  const [savingGemini, setSavingGemini] = useState(false);
  const [showKeyForm, setShowKeyForm] = useState(!config.connected);
  const [connecting, setConnecting] = useState(false);
  const [loadingModels, setLoadingModels] = useState(false);
  const [savingSelection, setSavingSelection] = useState(false);
  const [disconnecting, setDisconnecting] = useState(false);
  const [confirmDisconnect, setConfirmDisconnect] = useState(false);

  const [availableModels, setAvailableModels] = useState<OpenRouterModelOption[]>([]);
  const [draftSelected, setDraftSelected] = useState<OpenRouterModelOption[]>(
    config.selectedModels
  );
  const [searchQuery, setSearchQuery] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    setDraftSelected(config.selectedModels);
  }, [config.selectedModels]);

  const loadAvailableModels = async () => {
    setLoadingModels(true);
    setError(null);
    try {
      const res = await api.listOpenRouterModels();
      setAvailableModels(res.availableModels);
      onConfigUpdated(res.config);
      if (res.availableModels.length === 0) {
        setNotice('No free models were returned for this OpenRouter key right now.');
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load free models from OpenRouter.');
    } finally {
      setLoadingModels(false);
    }
  };

  useEffect(() => {
    if (config.connected) {
      void loadAvailableModels();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [config.connected]);

  useEffect(() => {
    void api.getGeminiConfig()
      .then((res) => setGeminiConfig(res.config))
      .catch(() => undefined);
  }, []);

  const handleSaveGeminiKey = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = geminiKeyInput.trim();
    if (trimmed.length < 8) {
      setError('Please paste a valid Gemini API key.');
      return;
    }
    setSavingGemini(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.saveGeminiApiKey(trimmed);
      setGeminiConfig(res.config);
      setGeminiKeyInput('');
      setNotice('Gemini API key saved on the server.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save the Gemini API key.');
    } finally {
      setSavingGemini(false);
    }
  };

  const handleDisconnectGemini = async () => {
    setSavingGemini(true);
    setError(null);
    try {
      const res = await api.disconnectGemini();
      setGeminiConfig(res.config);
      setNotice('Gemini database key disconnected.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect Gemini.');
    } finally {
      setSavingGemini(false);
    }
  };

  const handleConnect = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = apiKeyInput.trim();
    if (trimmed.length < 8) {
      setError('Please paste a valid OpenRouter API key (starts with sk-or-v1-…).');
      return;
    }

    setConnecting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.connectOpenRouter(trimmed);
      onConfigUpdated(res.config);
      setAvailableModels(res.availableModels);
      setDraftSelected(res.config.selectedModels);
      setApiKeyInput('');
      setShowKeyForm(false);
      setNotice(
        res.availableModels.length > 0
          ? `Connected! Found ${res.availableModels.length} free models. Select any models you want for the dropdown.`
          : 'Connected to OpenRouter, but no free models are currently listed.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not connect to OpenRouter.');
    } finally {
      setConnecting(false);
    }
  };

  const toggleModel = (model: OpenRouterModelOption) => {
    setError(null);
    setNotice(null);
    setDraftSelected((prev) => {
      const exists = prev.some((m) => m.id === model.id);
      if (exists) {
        return prev.filter((m) => m.id !== model.id);
      }
      return [...prev, model];
    });
  };

  const handleSaveSelection = async () => {
    setSavingSelection(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.saveOpenRouterModels(draftSelected);
      onConfigUpdated(res.config);
      setNotice(
        res.config.selectedModels.length > 0
          ? `Saved ${res.config.selectedModels.length} OpenRouter model${res.config.selectedModels.length === 1 ? '' : 's'} to the model dropdown.`
          : 'Cleared OpenRouter models from the dropdown.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save selected models.');
    } finally {
      setSavingSelection(false);
    }
  };

  const handleDisconnect = async () => {
    setDisconnecting(true);
    setError(null);
    setNotice(null);
    try {
      const res = await api.disconnectOpenRouter();
      onConfigUpdated(res.config);
      setAvailableModels([]);
      setDraftSelected([]);
      setShowKeyForm(true);
      setConfirmDisconnect(false);
      setNotice('OpenRouter disconnected. Any stories using OpenRouter were switched back to Gemini Helium.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not disconnect OpenRouter.');
      setConfirmDisconnect(false);
    } finally {
      setDisconnecting(false);
    }
  };

  const filteredModels = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list = q
      ? availableModels.filter(
          (m) => m.label.toLowerCase().includes(q) || m.rawId.toLowerCase().includes(q)
        )
      : availableModels;

    const selectedSet = new Set(draftSelected.map((m) => m.id));
    return [...list].sort((a, b) => {
      const aSel = selectedSet.has(a.id) ? 0 : 1;
      const bSel = selectedSet.has(b.id) ? 0 : 1;
      return aSel - bSel;
    });
  }, [availableModels, draftSelected, searchQuery]);

  const selectionDirty = useMemo(() => {
    const a = config.selectedModels.map((m) => m.id).join('|');
    const b = draftSelected.map((m) => m.id).join('|');
    return a !== b;
  }, [config.selectedModels, draftSelected]);

  return (
    <>
      <div
        className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-xs"
        role="dialog"
        aria-modal="true"
        aria-labelledby="openrouter-modal-title"
      >
        <div className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-xl dark:border-slate-800 dark:bg-[#12171E]">
          {/* Header */}
          <div className="flex items-start justify-between border-b border-slate-200 px-6 py-4 dark:border-slate-800">
            <div>
              <h2
                id="openrouter-modal-title"
                className="font-display text-xl font-semibold text-slate-900 dark:text-slate-50"
              >
                AI Provider Settings
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                Configure Gemini and OpenRouter. API keys are stored on the server and are not displayed back to the browser.
              </p>
            </div>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close OpenRouter settings"
              className="rounded-md p-2 text-slate-500 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="shrink-0 border-b border-slate-200 px-6 py-2.5 dark:border-slate-800">
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-900">
              {(['gemini', 'openrouter'] as const).map((provider) => (
                <button
                  key={provider}
                  type="button"
                  onClick={() => {
                    setActiveProvider(provider);
                    setError(null);
                    setNotice(null);
                  }}
                  className={`rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors ${
                    activeProvider === provider
                      ? 'bg-white text-slate-900 shadow-xs dark:bg-slate-800 dark:text-slate-100'
                      : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
                  }`}
                >
                  {provider === 'gemini' ? 'Gemini' : 'OpenRouter'}
                </button>
              ))}
            </div>
          </div>

          {/* Body */}
          <div className="studio-scroll flex-1 space-y-5 overflow-y-auto px-6 py-5">
            {error && (
              <div className="rounded-md border border-red-200 bg-red-50 px-3.5 py-2.5 text-xs font-medium text-red-800 dark:border-red-900/60 dark:bg-red-950/50 dark:text-red-200">
                {error}
              </div>
            )}

            {notice && (
              <div className="rounded-md border border-teal-200 bg-teal-50/80 px-3.5 py-2.5 text-xs font-medium text-teal-900 dark:border-teal-800/60 dark:bg-teal-950/40 dark:text-teal-200">
                {notice}
              </div>
            )}

            {activeProvider === 'gemini' && (
            <section className="rounded-lg border border-slate-200 p-4 dark:border-slate-800">
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Gemini API Key</h3>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                Save the built-in Gemini provider key securely on the server. The saved key is not displayed back here.
              </p>
              {geminiConfig.connected && (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-2 rounded-md bg-slate-50 px-3 py-2 dark:bg-slate-900">
                  <div className="text-xs text-slate-700 dark:text-slate-300">
                    {geminiConfig.source === 'env'
                      ? 'Gemini key active from server environment'
                      : 'Gemini key saved on the server'}
                  </div>
                  {geminiConfig.source === 'db' && (
                    <button type="button" onClick={() => void handleDisconnectGemini()} className="text-xs font-medium text-red-700 hover:text-red-800">
                      Disconnect
                    </button>
                  )}
                </div>
              )}
              <form onSubmit={handleSaveGeminiKey} className="mt-3 flex gap-2">
                <input
                  type="password"
                  value={geminiKeyInput}
                  onChange={(e) => setGeminiKeyInput(e.target.value)}
                  placeholder={geminiConfig.connected ? '••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••' : 'Paste GEMINI_API_KEY'}
                  className="min-w-0 flex-1 rounded border border-slate-300 px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950"
                />
                <button
                  type="submit"
                  disabled={savingGemini}
                  className="rounded bg-teal-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-60"
                >
                  {savingGemini ? 'Saving…' : geminiConfig.source === 'db' ? 'Replace Gemini key' : 'Save Gemini key'}
                </button>
              </form>
            </section>
            )}

            {activeProvider === 'openrouter' && (
            <>
            {/* Connection summary */}
            {config.connected && !showKeyForm && (
              <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50/80 px-4 py-3 dark:border-slate-800 dark:bg-[#0E1319]">
                <div className="flex items-center gap-3 min-w-0">
                  <KeyRound className="h-4 w-4 shrink-0 text-teal-700 dark:text-teal-400" />
                  <div className="min-w-0">
                    <div className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      OpenRouter key saved on the server
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setShowKeyForm(true);
                      setError(null);
                    }}
                    className="rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    Replace key
                  </button>
                  {config.source === 'db' && (
                    <button
                      type="button"
                      onClick={() => setConfirmDisconnect(true)}
                      className="inline-flex items-center gap-1 rounded border border-red-200 bg-white px-2.5 py-1 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900/60 dark:bg-slate-900 dark:text-red-300 dark:hover:bg-red-950/40"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                      Disconnect
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* API key connect form */}
            {showKeyForm && (
              <form
                onSubmit={handleConnect}
                className="space-y-3 rounded-lg border border-slate-200 bg-slate-50/70 p-4 dark:border-slate-800 dark:bg-[#0E1319]"
              >
                <div className="flex items-center justify-between gap-2">
                  <label
                    htmlFor="openrouter-api-key"
                    className="text-xs font-semibold text-slate-800 dark:text-slate-100"
                  >
                    OpenRouter API Key
                  </label>
                  {config.connected && (
                    <button
                      type="button"
                      onClick={() => {
                        setShowKeyForm(false);
                        setApiKeyInput('');
                      }}
                      className="text-xs text-slate-500 hover:text-slate-800 dark:text-slate-400 dark:hover:text-slate-200"
                    >
                      Cancel
                    </button>
                  )}
                </div>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <input
                    id="openrouter-api-key"
                    type="password"
                    autoComplete="off"
                    value={apiKeyInput}
                    onChange={(e) => setApiKeyInput(e.target.value)}
                    placeholder={config.connected ? '•••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••••' : 'sk-or-v1-...'}
                    className="flex-1 rounded-md border border-slate-300 bg-white px-3 py-2 font-mono text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                  <button
                    type="submit"
                    disabled={connecting}
                    className="inline-flex items-center justify-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-60 whitespace-nowrap dark:bg-teal-600 dark:hover:bg-teal-500"
                  >
                    {connecting && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                    {connecting ? 'Connecting…' : 'Connect & Load Free Models'}
                  </button>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  We verify your key against OpenRouter and automatically list only free ($0 prompt & completion) models.
                </p>
              </form>
            )}

            {/* Free Model Picker */}
            {config.connected && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs font-semibold text-slate-900 dark:text-slate-100">
                      Available Free Models
                    </h3>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">
                      {draftSelected.length} selected for the model dropdown
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={loadingModels}
                    onClick={() => void loadAvailableModels()}
                    className="inline-flex items-center gap-1.5 rounded border border-slate-300 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <RefreshCw className={`h-3.5 w-3.5 ${loadingModels ? 'animate-spin' : ''}`} />
                    Refresh list
                  </button>
                </div>

                {/* Search */}
                <div className="relative">
                  <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Filter free models (e.g. DeepSeek, Llama, Qwen, Mistral)..."
                    className="w-full rounded-md border border-slate-300 bg-white py-2 pr-3 pl-9 text-xs text-slate-900 placeholder:text-slate-400 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
                  />
                </div>

                {loadingModels && availableModels.length === 0 ? (
                  <div className="flex items-center justify-center gap-2 rounded-lg border border-dashed border-slate-300 py-10 text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    Fetching free models from OpenRouter…
                  </div>
                ) : filteredModels.length === 0 ? (
                  <div className="rounded-lg border border-dashed border-slate-300 py-8 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
                    No matching free models found.
                  </div>
                ) : (
                  <div className="studio-scroll max-h-64 space-y-1.5 overflow-y-auto pr-1">
                    {filteredModels.map((model) => {
                      const isSelected = draftSelected.some((m) => m.id === model.id);
                      const ctx = formatContext(model.contextLength);
                      return (
                        <button
                          key={model.id}
                          type="button"
                          onClick={() => toggleModel(model)}
                          className={`flex w-full items-center justify-between gap-3 rounded-lg border px-3 py-2.5 text-left transition-colors ${
                            isSelected
                              ? 'border-teal-700 bg-teal-50/70 dark:border-teal-500 dark:bg-teal-950/35'
                              : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50 dark:border-slate-800 dark:bg-slate-900/60 dark:hover:border-slate-700 dark:hover:bg-slate-800/60'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-slate-900 dark:text-slate-100">
                              {model.label}
                            </div>
                            <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">
                              {model.rawId}
                              {ctx ? ` · ${ctx}` : ''}
                            </div>
                          </div>
                          <span
                            className={`flex h-5 w-5 shrink-0 items-center justify-center rounded border ${
                              isSelected
                                ? 'border-teal-800 bg-teal-800 text-white dark:border-teal-500 dark:bg-teal-500 dark:text-slate-950'
                                : 'border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900'
                            }`}
                          >
                            {isSelected && <Check className="h-3.5 w-3.5" />}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
            </>
            )}
          </div>

          {/* Footer */}
          <div className="flex items-center justify-between gap-3 border-t border-slate-200 px-6 py-4 dark:border-slate-800">
            <span className="text-[11px] text-slate-500 dark:text-slate-400">
              Models appear under “OpenRouter (Free)” right below Gemini in the selector.
            </span>
            <div className="flex items-center gap-2 shrink-0">
              <button
                type="button"
                onClick={onClose}
                className="rounded-md border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
              >
                Close
              </button>
              {config.connected && activeProvider === 'openrouter' && (
                <button
                  type="button"
                  disabled={savingSelection || !selectionDirty}
                  onClick={() => void handleSaveSelection()}
                  className="inline-flex items-center gap-1.5 rounded-md bg-teal-800 px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-teal-900 disabled:opacity-50 dark:bg-teal-600 dark:hover:bg-teal-500"
                >
                  {savingSelection && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  {savingSelection ? 'Saving…' : 'Save Selection'}
                </button>
              )}
            </div>
          </div>
        </div>
      </div>

      {confirmDisconnect && (
        <ConfirmDialog
          title="Hey, are you sure?"
          message="This will remove your saved OpenRouter API key and selected models from SQLite. Any stories currently using OpenRouter will switch back to Gemini Helium."
          confirmLabel="Disconnect OpenRouter"
          busy={disconnecting}
          onConfirm={() => void handleDisconnect()}
          onCancel={() => {
            if (!disconnecting) setConfirmDisconnect(false);
          }}
        />
      )}
    </>
  );
}
