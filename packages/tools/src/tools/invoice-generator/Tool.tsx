"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Alert,
  Button,
  Field,
  Input,
  Select,
  Textarea,
  Toggle,
  downloadBlob,
  formatFileSize,
} from "@toolwright/ui";
import {
  INVOICE_LIMITS,
  buildInvoicePdf,
  calculateInvoiceTotals,
  createDefaultInvoice,
  formatBpsRate,
  formatMoneyMinor,
  formatQuantityMilli,
  parseInvoiceJson,
  parsePercentBps,
  serializeInvoiceJson,
  type CurrencyPosition,
  type DiscountMode,
  type InvoiceData,
  type InvoiceLineItem,
  type InvoicePageSize,
  type InvoicePdfLogo,
} from "@toolwright/core/invoice-generator";
import { loadPdfFont } from "../../shared/pdf-fonts";
import { DownloadResult } from "../../shared/pdf-ui";

const STORAGE_KEY = "tw-invoice-draft";

const CURRENCY_PRESETS = [
  { label: "USD ($)", symbol: "$", position: "prefix" as const, decimals: 2 as const },
  { label: "EUR (€ prefix)", symbol: "€", position: "prefix" as const, decimals: 2 as const },
  { label: "EUR (€ suffix)", symbol: "€", position: "suffix" as const, decimals: 2 as const },
  { label: "GBP (£)", symbol: "£", position: "prefix" as const, decimals: 2 as const },
  { label: "CHF (CHF )", symbol: "CHF ", position: "prefix" as const, decimals: 2 as const },
  { label: "JPY (¥)", symbol: "¥", position: "prefix" as const, decimals: 0 as const },
] as const;

export default function Tool() {
  // Plain React state only: invoice details never go into the URL.
  const [invoice, setInvoice] = useState<InvoiceData>(() => createDefaultInvoice());
  const [rememberDraft, setRememberDraft] = useState<boolean>(false);
  const [hasSavedDraft, setHasSavedDraft] = useState<boolean>(false);
  const [logo, setLogo] = useState<{ name: string; previewUrl: string; pdfLogo: InvoicePdfLogo } | null>(null);
  const [pdfBytes, setPdfBytes] = useState<Uint8Array | null>(null);
  const [busy, setBusy] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const nextItemRef = useRef<number>(10);
  const importInputRef = useRef<HTMLInputElement | null>(null);
  const logoInputRef = useRef<HTMLInputElement | null>(null);
  const logoUrlRef = useRef<string | null>(null);

  // Restore opt-in local draft on mount only if the user previously turned saving on.
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      if (saved) {
        setInvoice(parseInvoiceJson(saved));
        setRememberDraft(true);
        setHasSavedDraft(true);
      }
    } catch {
      // Ignore corrupt or unavailable localStorage.
    }
  }, []);

  // Another tab deleted the saved draft: stop saving here too, or the next change would bring it back.
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if ((event.key !== null && event.key !== STORAGE_KEY) || event.newValue !== null) return;
      setRememberDraft(false);
      setHasSavedDraft(false);
    };
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  // Persist draft only when the user explicitly opted in.
  useEffect(() => {
    if (!rememberDraft) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, serializeInvoiceJson(invoice));
      setHasSavedDraft(true);
    } catch {
      // Storage full or unavailable.
    }
  }, [invoice, rememberDraft]);

  useEffect(() => {
    return () => {
      if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    };
  }, []);

  const totals = useMemo(() => calculateInvoiceTotals(invoice), [invoice]);

  const updateInvoice = (updater: (prev: InvoiceData) => InvoiceData) => {
    setPdfBytes(null);
    setError(null);
    setNotice(null);
    setInvoice(updater);
  };

  const handleToggleRemember = (checked: boolean) => {
    setRememberDraft(checked);
    if (checked) {
      try {
        window.localStorage.setItem(STORAGE_KEY, serializeInvoiceJson(invoice));
        setHasSavedDraft(true);
        setNotice("Draft saving is on. Your invoice is stored only in this browser's local storage.");
      } catch {
        setError("Browser storage is unavailable, so the draft could not be saved locally.");
        setRememberDraft(false);
      }
    } else {
      try {
        window.localStorage.removeItem(STORAGE_KEY);
      } catch {
        // ignore
      }
      setHasSavedDraft(false);
      setNotice("Draft saving turned off and saved local copy removed.");
    }
  };

  const handleDeleteSavedData = () => {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    setRememberDraft(false);
    setHasSavedDraft(false);
    setNotice("Saved invoice data deleted from this browser.");
  };

  const updateLineItem = (id: string, patch: Partial<InvoiceLineItem>) => {
    updateInvoice((prev) => ({
      ...prev,
      items: prev.items.map((it) => (it.id === id ? { ...it, ...patch } : it)),
    }));
  };

  const addLineItem = () => {
    if (invoice.items.length >= INVOICE_LIMITS.maxLineItems) {
      setError(`Up to ${INVOICE_LIMITS.maxLineItems} line items are supported.`);
      return;
    }
    const id = `item-${nextItemRef.current++}`;
    updateInvoice((prev) => ({
      ...prev,
      items: [...prev.items, { id, description: "", quantity: "1", unitPrice: "0.00", taxRate: "0" }],
    }));
  };

  const removeLineItem = (id: string) => {
    if (invoice.items.length <= 1) return;
    updateInvoice((prev) => ({ ...prev, items: prev.items.filter((it) => it.id !== id) }));
  };

  const handleLogoChange = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setPdfBytes(null);
    if (file.size > INVOICE_LIMITS.maxLogoBytes) {
      setError(`Logo image exceeds the ${Math.round(INVOICE_LIMITS.maxLogoBytes / (1024 * 1024))} MB limit.`);
      return;
    }
    if (file.type !== "image/png" && file.type !== "image/jpeg") {
      setError("Logo must be a PNG or JPEG image.");
      return;
    }
    const bytes = new Uint8Array(await file.arrayBuffer());
    if (logoUrlRef.current) URL.revokeObjectURL(logoUrlRef.current);
    const previewUrl = typeof URL.createObjectURL === "function" ? URL.createObjectURL(file) : "";
    logoUrlRef.current = previewUrl || null;
    setLogo({ name: file.name, previewUrl, pdfLogo: { bytes, mime: file.type } });
  };

  const handleRemoveLogo = () => {
    if (logoUrlRef.current) {
      URL.revokeObjectURL(logoUrlRef.current);
      logoUrlRef.current = null;
    }
    setLogo(null);
    setPdfBytes(null);
    if (logoInputRef.current) logoInputRef.current.value = "";
  };

  const handleExportJson = () => {
    const json = serializeInvoiceJson(invoice);
    const safeNum = invoice.invoiceNumber.trim().replace(/[^A-Za-z0-9_-]+/g, "-") || "invoice";
    downloadBlob(new Blob([json], { type: "application/json" }), `${safeNum}.json`);
  };

  const handleImportJson = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setNotice(null);
    setPdfBytes(null);
    try {
      const text = await file.text();
      const loaded = parseInvoiceJson(text);
      setInvoice(loaded);
      setNotice(`Loaded invoice from ${file.name}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not import JSON file.");
    } finally {
      if (importInputRef.current) importInputRef.current.value = "";
    }
  };

  const handleGeneratePdf = async () => {
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const bytes = await buildInvoicePdf(invoice, {
        logo: logo?.pdfLogo ?? null,
        loadFont: loadPdfFont,
      });
      setPdfBytes(bytes);
    } catch (err) {
      setPdfBytes(null);
      setError(err instanceof Error ? err.message : "Could not generate PDF.");
    } finally {
      setBusy(false);
    }
  };

  const safePdfName = `${invoice.invoiceNumber.trim().replace(/[^A-Za-z0-9_-]+/g, "-") || "invoice"}.pdf`;

  return (
    <div className="flex flex-col gap-6">
      {/* Backup & opt-in local storage toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3 border border-border bg-card p-3">
        <div className="flex flex-wrap items-center gap-3">
          <Toggle
            label="Remember draft in this browser (off by default)"
            checked={rememberDraft}
            onCheckedChange={handleToggleRemember}
          />
          {hasSavedDraft || rememberDraft ? (
            <Button variant="ghost" size="sm" onClick={handleDeleteSavedData}>
              Delete saved data
            </Button>
          ) : null}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={handleExportJson}>
            Export JSON
          </Button>
          <Button variant="outline" size="sm" onClick={() => importInputRef.current?.click()}>
            Import JSON
          </Button>
          <input
            ref={importInputRef}
            type="file"
            accept=".json,application/json"
            aria-label="Import invoice JSON file"
            className="sr-only"
            onChange={(e) => handleImportJson(e.target.files?.[0] ?? null)}
          />
        </div>
      </div>

      {error ? <Alert tone="error">{error}</Alert> : null}
      {notice ? <Alert tone="info">{notice}</Alert> : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1.08fr)_minmax(0,0.92fr)]">
        {/* Form column */}
        <div className="flex flex-col gap-5 border border-border bg-card p-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Invoice number">
              {(id) => (
                <Input
                  id={id}
                  value={invoice.invoiceNumber}
                  onChange={(e) => updateInvoice((p) => ({ ...p, invoiceNumber: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Issue date">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={invoice.issueDate}
                  onChange={(e) => updateInvoice((p) => ({ ...p, issueDate: e.target.value }))}
                />
              )}
            </Field>
            <Field label="Due date">
              {(id) => (
                <Input
                  id={id}
                  type="date"
                  value={invoice.dueDate}
                  onChange={(e) => updateInvoice((p) => ({ ...p, dueDate: e.target.value }))}
                />
              )}
            </Field>
          </div>

          {/* Page size, currency and logo */}
          <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-4">
            <Field label="Page size">
              {(id) => (
                <Select
                  id={id}
                  value={invoice.pageSize}
                  onChange={(e) => updateInvoice((p) => ({ ...p, pageSize: e.target.value as InvoicePageSize }))}
                >
                  <option value="A4">A4 (210 × 297 mm)</option>
                  <option value="Letter">Letter (8.5 × 11 in)</option>
                </Select>
              )}
            </Field>
            <Field label="Currency symbol">
              {(id) => (
                <Input
                  id={id}
                  value={invoice.currency.symbol}
                  maxLength={10}
                  onChange={(e) =>
                    updateInvoice((p) => ({ ...p, currency: { ...p.currency, symbol: e.target.value } }))
                  }
                />
              )}
            </Field>
            <Field label="Symbol position">
              {(id) => (
                <Select
                  id={id}
                  value={invoice.currency.position}
                  onChange={(e) =>
                    updateInvoice((p) => ({
                      ...p,
                      currency: { ...p.currency, position: e.target.value as CurrencyPosition },
                    }))
                  }
                >
                  <option value="prefix">Before amount ($100.00)</option>
                  <option value="suffix">After amount (100.00 €)</option>
                </Select>
              )}
            </Field>
            <Field label="Decimals">
              {(id) => (
                <Select
                  id={id}
                  value={String(invoice.currency.decimals)}
                  onChange={(e) =>
                    updateInvoice((p) => ({
                      ...p,
                      currency: { ...p.currency, decimals: e.target.value === "0" ? 0 : 2 },
                    }))
                  }
                >
                  <option value="2">2 decimals (0.00)</option>
                  <option value="0">0 decimals (whole)</option>
                </Select>
              )}
            </Field>
          </div>

          <div className="flex flex-wrap items-center gap-x-1.5 gap-y-[18px]">
            <span className="font-mono text-xs text-muted-foreground">Presets:</span>
            {CURRENCY_PRESETS.map((preset) => (
              <button
                key={preset.label}
                type="button"
                onClick={() =>
                  updateInvoice((p) => ({
                    ...p,
                    currency: { symbol: preset.symbol, position: preset.position, decimals: preset.decimals },
                  }))
                }
                className="tap-tall border border-border bg-background px-2 py-0.5 font-mono text-xs text-foreground hover:bg-muted"
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Optional logo */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border pt-3">
            <div className="text-xs text-muted-foreground">
              {logo ? `Logo attached: ${logo.name} (${formatFileSize(logo.pdfLogo.bytes.length)})` : "Optional logo (PNG or JPEG, embedded in the PDF header)"}
            </div>
            <div className="flex gap-2">
              <Button variant="outline" size="sm" onClick={() => logoInputRef.current?.click()}>
                {logo ? "Replace logo" : "Add logo"}
              </Button>
              {logo ? (
                <Button variant="ghost" size="sm" onClick={handleRemoveLogo}>
                  Remove logo
                </Button>
              ) : null}
              <input
                ref={logoInputRef}
                type="file"
                accept="image/png,image/jpeg"
                aria-label="Upload logo PNG or JPEG"
                className="sr-only"
                onChange={(e) => handleLogoChange(e.target.files?.[0] ?? null)}
              />
            </div>
          </div>

          {/* Seller and buyer */}
          <div className="grid gap-4 border-t border-border pt-4 sm:grid-cols-2">
            <div className="flex flex-col gap-3">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">From (Seller)</h2>
              <Field label="Seller name">
                {(id) => (
                  <Input
                    id={id}
                    value={invoice.seller.name}
                    onChange={(e) => updateInvoice((p) => ({ ...p, seller: { ...p.seller, name: e.target.value } }))}
                  />
                )}
              </Field>
              <Field label="Seller address">
                {(id) => (
                  <Textarea
                    id={id}
                    rows={2}
                    value={invoice.seller.address}
                    onChange={(e) => updateInvoice((p) => ({ ...p, seller: { ...p.seller, address: e.target.value } }))}
                  />
                )}
              </Field>
              <Field label="Seller tax number">
                {(id) => (
                  <Input
                    id={id}
                    value={invoice.seller.taxId}
                    onChange={(e) => updateInvoice((p) => ({ ...p, seller: { ...p.seller, taxId: e.target.value } }))}
                    placeholder="Optional VAT / EIN / ABN"
                  />
                )}
              </Field>
            </div>

            <div className="flex flex-col gap-3">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">Bill to (Buyer)</h2>
              <Field label="Buyer name">
                {(id) => (
                  <Input
                    id={id}
                    value={invoice.buyer.name}
                    onChange={(e) => updateInvoice((p) => ({ ...p, buyer: { ...p.buyer, name: e.target.value } }))}
                  />
                )}
              </Field>
              <Field label="Buyer address">
                {(id) => (
                  <Textarea
                    id={id}
                    rows={2}
                    value={invoice.buyer.address}
                    onChange={(e) => updateInvoice((p) => ({ ...p, buyer: { ...p.buyer, address: e.target.value } }))}
                  />
                )}
              </Field>
              <Field label="Buyer tax number">
                {(id) => (
                  <Input
                    id={id}
                    value={invoice.buyer.taxId}
                    onChange={(e) => updateInvoice((p) => ({ ...p, buyer: { ...p.buyer, taxId: e.target.value } }))}
                    placeholder="Optional tax number"
                  />
                )}
              </Field>
            </div>
          </div>

          {/* Line items */}
          <div className="flex flex-col gap-3 border-t border-border pt-4">
            <div className="flex items-center justify-between">
              <h2 className="font-mono text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                Line items ({invoice.items.length})
              </h2>
              <Button variant="outline" size="sm" onClick={addLineItem}>
                Add line item
              </Button>
            </div>

            {invoice.items.map((item, idx) => (
              <div key={item.id} className="grid gap-2 border border-border bg-background p-3 sm:grid-cols-[minmax(0,2fr)_72px_100px_76px_auto]">
                <Field label={`Item ${idx + 1} description`}>
                  {(id) => (
                    <Input
                      id={id}
                      value={item.description}
                      onChange={(e) => updateLineItem(item.id, { description: e.target.value })}
                      placeholder="Service or product"
                    />
                  )}
                </Field>
                <Field label={`Item ${idx + 1} qty`}>
                  {(id) => (
                    <Input
                      id={id}
                      inputMode="decimal"
                      value={item.quantity}
                      onChange={(e) => updateLineItem(item.id, { quantity: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={`Item ${idx + 1} unit price`}>
                  {(id) => (
                    <Input
                      id={id}
                      inputMode="decimal"
                      value={item.unitPrice}
                      onChange={(e) => updateLineItem(item.id, { unitPrice: e.target.value })}
                    />
                  )}
                </Field>
                <Field label={`Item ${idx + 1} tax (%)`}>
                  {(id) => (
                    <Input
                      id={id}
                      inputMode="decimal"
                      value={item.taxRate}
                      onChange={(e) => updateLineItem(item.id, { taxRate: e.target.value })}
                    />
                  )}
                </Field>
                <div className="flex items-end">
                  <Button
                    variant="ghost"
                    size="sm"
                    className="tap-area"
                    disabled={invoice.items.length <= 1}
                    aria-label={`Remove line item ${idx + 1}`}
                    onClick={() => removeLineItem(item.id)}
                  >
                    ×
                  </Button>
                </div>
              </div>
            ))}
          </div>

          {/* Discount */}
          <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <Field label="Discount type">
              {(id) => (
                <Select
                  id={id}
                  value={invoice.discount.mode}
                  onChange={(e) =>
                    updateInvoice((p) => ({ ...p, discount: { ...p.discount, mode: e.target.value as DiscountMode } }))
                  }
                >
                  <option value="percent">Percentage (%)</option>
                  <option value="fixed">Fixed amount</option>
                </Select>
              )}
            </Field>
            <Field label={invoice.discount.mode === "percent" ? "Discount (%)" : "Discount amount"}>
              {(id) => (
                <Input
                  id={id}
                  inputMode="decimal"
                  value={invoice.discount.value}
                  onChange={(e) =>
                    updateInvoice((p) => ({ ...p, discount: { ...p.discount, value: e.target.value } }))
                  }
                />
              )}
            </Field>
          </div>

          {/* Payment details & notes */}
          <div className="grid gap-3 border-t border-border pt-4 sm:grid-cols-2">
            <Field label="Payment details">
              {(id) => (
                <Textarea
                  id={id}
                  rows={3}
                  value={invoice.paymentDetails}
                  onChange={(e) => updateInvoice((p) => ({ ...p, paymentDetails: e.target.value }))}
                  placeholder="Bank name, IBAN / routing number, payment terms"
                />
              )}
            </Field>
            <Field label="Notes">
              {(id) => (
                <Textarea
                  id={id}
                  rows={3}
                  value={invoice.notes}
                  onChange={(e) => updateInvoice((p) => ({ ...p, notes: e.target.value }))}
                  placeholder="Additional notes or terms"
                />
              )}
            </Field>
          </div>

          <Button onClick={handleGeneratePdf} disabled={busy}>
            {busy ? "Building PDF…" : "Generate PDF invoice"}
          </Button>
        </div>

        {/* Live preview column */}
        <div className="flex flex-col gap-4">
          <div
            role="group"
            aria-label="Live invoice preview"
            className="flex flex-col gap-5 border border-foreground bg-card p-6 text-card-foreground"
          >
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border pb-4">
              <div className="flex flex-col gap-1">
                {logo?.previewUrl ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={logo.previewUrl} alt="Seller logo preview" className="mb-1 max-h-12 max-w-[140px] object-contain" />
                ) : null}
                <p className="font-display text-lg font-semibold">{invoice.seller.name || "Seller name"}</p>
                {invoice.seller.address ? (
                  <p className="whitespace-pre-line text-xs text-muted-foreground">{invoice.seller.address}</p>
                ) : null}
                {invoice.seller.taxId ? <p className="font-mono text-xs text-muted-foreground">{invoice.seller.taxId}</p> : null}
              </div>

              <div className="text-right">
                <p className="font-display text-2xl font-bold tracking-tight text-primary">INVOICE</p>
                {invoice.invoiceNumber ? (
                  <p className="mt-1 font-mono text-xs font-medium">#{invoice.invoiceNumber}</p>
                ) : null}
                {invoice.issueDate ? (
                  <p className="font-mono text-xs text-muted-foreground">Issued: {invoice.issueDate}</p>
                ) : null}
                {invoice.dueDate ? (
                  <p className="font-mono text-xs text-muted-foreground">Due: {invoice.dueDate}</p>
                ) : null}
              </div>
            </div>

            <div>
              <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Bill to</p>
              <p className="mt-1 font-medium">{invoice.buyer.name || "Buyer name"}</p>
              {invoice.buyer.address ? (
                <p className="whitespace-pre-line text-xs text-muted-foreground">{invoice.buyer.address}</p>
              ) : null}
              {invoice.buyer.taxId ? <p className="font-mono text-xs text-muted-foreground">{invoice.buyer.taxId}</p> : null}
            </div>

            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">
                <thead>
                  <tr className="border-y border-border bg-muted text-left font-mono">
                    <th className="px-2 py-1.5">Description</th>
                    <th className="px-2 py-1.5 text-right">Qty</th>
                    <th className="px-2 py-1.5 text-right">Unit</th>
                    <th className="px-2 py-1.5 text-right">Tax</th>
                    <th className="px-2 py-1.5 text-right">Amount</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border">
                  {totals.lines.map((line) => (
                    <tr key={line.id}>
                      <td className="px-2 py-2">{line.description || "Item"}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">{formatQuantityMilli(line.quantityMilli)}</td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums">
                        {formatMoneyMinor(line.unitPriceMinor, invoice.currency)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono tabular-nums text-muted-foreground">
                        {formatBpsRate(line.taxRateBps)}
                      </td>
                      <td className="px-2 py-2 text-right font-mono font-medium tabular-nums">
                        {formatMoneyMinor(line.lineNetMinor, invoice.currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="ml-auto flex w-full max-w-xs flex-col gap-1.5 text-xs">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Subtotal</span>
                <span className="font-mono tabular-nums" data-testid="invoice-subtotal">
                  {formatMoneyMinor(totals.subtotalMinor, invoice.currency)}
                </span>
              </div>
              {totals.discountMinor > 0 ? (
                <div className="flex justify-between">
                  <span className="text-muted-foreground">
                    Discount{invoice.discount.mode === "percent" ? ` (${formatBpsRate(parsePercentBps(invoice.discount.value))})` : ""}
                  </span>
                  <span className="font-mono tabular-nums" data-testid="invoice-discount">
                    -{formatMoneyMinor(totals.discountMinor, invoice.currency)}
                  </span>
                </div>
              ) : null}
              {totals.taxBreakdown.map((tax) => (
                <div key={tax.rateBps} className="flex justify-between">
                  <span className="text-muted-foreground">Tax ({tax.rateLabel})</span>
                  <span className="font-mono tabular-nums">{formatMoneyMinor(tax.taxMinor, invoice.currency)}</span>
                </div>
              ))}
              <div className="mt-1 flex justify-between border-t border-foreground pt-2 text-sm font-semibold">
                <span>Total</span>
                <span className="font-mono tabular-nums text-primary" data-testid="invoice-total">
                  {formatMoneyMinor(totals.grandTotalMinor, invoice.currency)}
                </span>
              </div>
            </div>

            {invoice.paymentDetails ? (
              <div className="border-t border-border pt-3 text-xs">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Payment details</p>
                <p className="mt-1 whitespace-pre-line">{invoice.paymentDetails}</p>
              </div>
            ) : null}

            {invoice.notes ? (
              <div className="border-t border-border pt-3 text-xs">
                <p className="font-mono text-[11px] uppercase tracking-wider text-muted-foreground">Notes</p>
                <p className="mt-1 whitespace-pre-line text-muted-foreground">{invoice.notes}</p>
              </div>
            ) : null}
          </div>

          {pdfBytes ? (
            <DownloadResult
              data={pdfBytes}
              filename={safePdfName}
              mime="application/pdf"
              note={`${invoice.pageSize} · selectable text`}
              continueWith
            />
          ) : null}

          <p className="text-xs text-muted-foreground">
            This tool creates a formatted PDF document in your browser. It does not provide tax or legal advice and does not know any country&rsquo;s invoicing regulations; you are responsible for checking what your invoice must include. Nothing leaves your device.
          </p>
        </div>
      </div>
    </div>
  );
}
