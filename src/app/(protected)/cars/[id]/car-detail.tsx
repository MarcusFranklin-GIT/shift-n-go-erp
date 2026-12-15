"use client";

import { useState, useEffect } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type {
  Car,
  CarContribution,
  CarExpense,
  CarSale,
  CarSaleShare,
  CapitalSummaryRow,
  InvestorFreeBalance,
  Party,
  SalePreview,
} from "@/lib/types";
import { formatINR, formatDate, parseAmount, parseINR, todayIST } from "@/lib/format";
import { buildSaleShares } from "@/lib/sale-shares";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Plus } from "lucide-react";
import { PageHeader, Money, MoneyInput, StatusChip, StatCard, FormError } from "@/components/app";
import { CashBankSplit, EMPTY_SPLIT, splitFrom, splitValues, type Split } from "@/components/cash-bank-split";

export function CarDetail({
  car,
  contributions,
  expenses,
  capitalSummary,
  company,
  investors,
  sale,
  saleShares,
  saleResult,
  saleLoadError,
}: {
  car: Car;
  contributions: CarContribution[];
  expenses: CarExpense[];
  capitalSummary: CapitalSummaryRow[];
  company: Party;
  investors: InvestorFreeBalance[];
  sale: CarSale | null;
  saleShares: CarSaleShare[];
  saleResult: number;
  saleLoadError: string | null;
}) {
  const title = [car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || "Car";
  const isSold = car.status === "Sold";
  const totalCost = capitalSummary.reduce((s, r) => s + Number(r.total_capital), 0);

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <Link href="/cars" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft size={20} />
        </Link>
        <PageHeader
          title={title}
          action={<StatusChip status={car.status} />}
          className="flex-1"
        />
      </div>

      {car.reg_no && (
        <p className="text-xs text-muted-foreground font-mono -mt-4">{car.reg_no}</p>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Purchase price" value={<Money amount={Number(car.purchase_price)} />} />
        <StatCard
          label="Listed price"
          value={car.listed_price ? <Money amount={Number(car.listed_price)} /> : "—"}
        />
        <StatCard label="Total cost" value={<Money amount={totalCost} />} />
        <StatCard label="Purchased on" value={formatDate(car.purchased_on)} />
      </div>

      <CapitalSummarySection summary={capitalSummary} />

      {!isSold && (
        <ContributionsSection
          carId={car.id}
          contributions={contributions}
          company={company}
          investors={investors}
          capitalSummary={capitalSummary}
        />
      )}

      <ExpensesSection
        carId={car.id}
        expenses={expenses}
        company={company}
        investors={investors}
        capitalSummary={capitalSummary}
        isSold={isSold}
      />

      {sale ? (
        <SaleSection
          sale={sale}
          shares={saleShares}
          result={saleResult}
          loadError={saleLoadError}
          capitalSummary={capitalSummary}
        />
      ) : (
        !isSold && (
          <RecordSaleSection
            carId={car.id}
            listedPrice={car.listed_price}
            capitalSummary={capitalSummary}
          />
        )
      )}
    </div>
  );
}

function CapitalSummarySection({ summary }: { summary: CapitalSummaryRow[] }) {
  if (summary.length === 0) return null;

  return (
    <div className="space-y-2">
      <h2 className="text-sm font-medium text-muted-foreground">Capital in this car</h2>
      <div className="flex flex-col divide-y rounded-lg border bg-card">
        {summary.map((row) => (
          <div key={row.party_id} className="flex items-center justify-between px-4 py-3">
            <div>
              <p className="text-sm font-medium">{row.party_name}</p>
              <p className="text-xs text-muted-foreground">
                {Number(row.contributions) > 0 && `Contrib: ${formatINR(Number(row.contributions), false)}`}
                {Number(row.contributions) > 0 && Number(row.expenses) > 0 && " + "}
                {Number(row.expenses) > 0 && `Expenses: ${formatINR(Number(row.expenses), false)}`}
              </p>
            </div>
            <Money amount={Number(row.total_capital)} className="text-sm font-medium" />
          </div>
        ))}
      </div>
    </div>
  );
}

function ContributionsSection({
  carId,
  contributions,
  company,
  investors,
  capitalSummary,
}: {
  carId: string;
  contributions: CarContribution[];
  company: Party;
  investors: InvestorFreeBalance[];
  capitalSummary: CapitalSummaryRow[];
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function handleClose() {
    setOpen(false);
    router.refresh();
  }

  const partyNameMap = new Map<string, string>();
  partyNameMap.set(company.id, company.name);
  for (const inv of investors) partyNameMap.set(inv.party_id, inv.party_name);
  for (const row of capitalSummary) partyNameMap.set(row.party_id, row.party_name);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">Contributions</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="sm" variant="outline" />}>
            <Plus size={14} className="mr-1" />
            Add
          </DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Add contribution</DialogTitle>
            </DialogHeader>
            <ContributionForm
              carId={carId}
              company={company}
              investors={investors}
              onDone={handleClose}
            />
          </DialogContent>
        </Dialog>
      </div>
      {contributions.length === 0 ? (
        <p className="text-sm text-muted-foreground py-2">No contributions yet.</p>
      ) : (
        <div className="flex flex-col divide-y rounded-lg border bg-card">
          {contributions.map((c) => (
            <div key={c.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-sm font-medium">{partyNameMap.get(c.party_id) ?? "—"}</p>
                <p className="text-xs text-muted-foreground">{formatDate(c.date)}</p>
              </div>
              <Money amount={Number(c.amount)} className="text-sm font-medium" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ContributionForm({
  carId,
  company,
  investors,
  onDone,
}: {
  carId: string;
  company: Party;
  investors: InvestorFreeBalance[];
  onDone: () => void;
}) {
  const [partyId, setPartyId] = useState(company.id);
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [split, setSplit] = useState(EMPTY_SPLIT);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isInvestor = partyId !== company.id;
  const free = isInvestor
    ? Number(investors.find((i) => i.party_id === partyId)?.free_balance ?? 0)
    : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("add_car_contribution", {
      p_car_id: carId,
      p_party_id: partyId,
      p_amount: parseINR(amount),
      p_date: date,
      ...(!isInvestor && { p_cash: splitValues(split).cash, p_bank: splitValues(split).bank }),
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Party</Label>
        <Select value={partyId} onValueChange={(v) => v && setPartyId(v)}>
          <SelectTrigger className="text-[16px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-[60]">
            <SelectItem value={company.id}>{company.name} (Company)</SelectItem>
            {investors.map((inv) => (
              <SelectItem key={inv.party_id} value={inv.party_id}>
                {inv.party_name} ({formatINR(Number(inv.free_balance), false)} free)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {free !== null && (
          <p className="text-xs text-muted-foreground">
            Free balance: <Money amount={free} decimals={false} className="text-xs" />
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label>Amount</Label>
        <MoneyInput
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="text-[16px]" />
      </div>
      {!isInvestor && <CashBankSplit total={amount} value={split} onChange={setSplit} />}
      <FormError message={error} />
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : "Add contribution"}
      </Button>
    </form>
  );
}

function ExpensesSection({
  carId,
  expenses,
  company,
  investors,
  capitalSummary,
  isSold,
}: {
  carId: string;
  expenses: CarExpense[];
  company: Party;
  investors: InvestorFreeBalance[];
  capitalSummary: CapitalSummaryRow[];
  isSold: boolean;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function handleClose() {
    setOpen(false);
    router.refresh();
  }

  const partyNameMap = new Map<string, string>();
  partyNameMap.set(company.id, company.name);
  for (const inv of investors) partyNameMap.set(inv.party_id, inv.party_name);
  for (const row of capitalSummary) partyNameMap.set(row.party_id, row.party_name);

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">Expenses</h2>
        {!isSold && (
          <Dialog open={open} onOpenChange={setOpen}>
            <DialogTrigger render={<Button size="sm" variant="outline" />}>
              <Plus size={14} className="mr-1" />
              Add
            </DialogTrigger>
            <DialogContent className="max-h-[90dvh] overflow-y-auto">
              <DialogHeader>
                <DialogTitle>Add expense</DialogTitle>
              </DialogHeader>
              <ExpenseForm
                carId={carId}
                company={company}
                investors={investors}
                onDone={handleClose}
              />
            </DialogContent>
          </Dialog>
        )}
      </div>
      {expenses.length === 0 ? (
        <p className="text-sm text-muted-foreground py-2">No expenses yet.</p>
      ) : (
        <div className="flex flex-col divide-y rounded-lg border bg-card">
          {expenses.map((exp) => (
            <div key={exp.id} className="flex items-center justify-between px-4 py-3">
              <div>
                <p className="text-sm font-medium">{exp.category}</p>
                <p className="text-xs text-muted-foreground">
                  {partyNameMap.get(exp.paid_by_party_id) ?? "—"} · {formatDate(exp.date)}
                  {exp.note && ` · ${exp.note}`}
                </p>
              </div>
              <Money amount={Number(exp.amount)} className="text-sm font-medium" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function ExpenseForm({
  carId,
  company,
  investors,
  onDone,
}: {
  carId: string;
  company: Party;
  investors: InvestorFreeBalance[];
  onDone: () => void;
}) {
  const [paidBy, setPaidBy] = useState(company.id);
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(todayIST());
  const [note, setNote] = useState("");
  const [split, setSplit] = useState(EMPTY_SPLIT);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isInvestor = paidBy !== company.id;
  const free = isInvestor
    ? Number(investors.find((i) => i.party_id === paidBy)?.free_balance ?? 0)
    : null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("add_car_expense", {
      p_car_id: carId,
      p_paid_by_party_id: paidBy,
      p_category: category,
      p_amount: parseINR(amount),
      p_date: date,
      p_note: note || null,
      ...(!isInvestor && { p_cash: splitValues(split).cash, p_bank: splitValues(split).bank }),
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Category</Label>
        <Input
          value={category}
          onChange={(e) => setCategory(e.target.value)}
          placeholder="e.g. Repairs, Transport, RTO"
          required
          className="text-[16px]"
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Paid by</Label>
        <Select value={paidBy} onValueChange={(v) => v && setPaidBy(v)}>
          <SelectTrigger className="text-[16px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent className="z-[60]">
            <SelectItem value={company.id}>{company.name} (Company)</SelectItem>
            {investors.map((inv) => (
              <SelectItem key={inv.party_id} value={inv.party_id}>
                {inv.party_name} ({formatINR(Number(inv.free_balance), false)} free)
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {free !== null && (
          <p className="text-xs text-muted-foreground">
            Free balance: <Money amount={free} decimals={false} className="text-xs" />
          </p>
        )}
      </div>
      <div className="flex flex-col gap-2">
        <Label>Amount</Label>
        <MoneyInput
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Note</Label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} className="text-[16px]" />
      </div>
      {!isInvestor && <CashBankSplit total={amount} value={split} onChange={setSplit} />}
      <FormError message={error} />
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : "Add expense"}
      </Button>
    </form>
  );
}

function SaleSection({
  sale,
  shares,
  result,
  loadError,
  capitalSummary,
}: {
  sale: CarSale;
  shares: CarSaleShare[];
  result: number;
  loadError: string | null;
  capitalSummary: CapitalSummaryRow[];
}) {
  const [editOpen, setEditOpen] = useState(false);
  const router = useRouter();
  const partyNameMap = new Map<string, string>();
  for (const row of capitalSummary) partyNameMap.set(row.party_id, row.party_name);
  const distribution = shares.filter((s) => Number(s.amount) !== 0);
  const initialShares = Object.fromEntries(shares.map((s) => [s.party_id, String(s.amount)]));

  function handleEditDone() {
    setEditOpen(false);
    router.refresh();
  }

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">Sale</h2>
        <Dialog open={editOpen} onOpenChange={setEditOpen}>
          <DialogTrigger disabled={loadError !== null} render={<Button size="sm" variant="outline" />}>Edit sale</DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Edit sale</DialogTitle>
            </DialogHeader>
            <SaleForm
              carId={sale.car_id}
              capitalSummary={capitalSummary}
              mode="edit"
              initialPrice={String(sale.sale_price)}
              initialBuyer={sale.buyer ?? ""}
              initialSoldOn={sale.sold_on}
              initialShares={initialShares}
              initialSplit={splitFrom(sale.return_cash, sale.return_bank)}
              onDone={handleEditDone}
            />
          </DialogContent>
        </Dialog>
      </div>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sale price" value={<Money amount={Number(sale.sale_price)} />} />
        <StatCard label="Sold on" value={formatDate(sale.sold_on)} />
        <StatCard label="Buyer" value={sale.buyer ?? "—"} />
        <StatCard label="Version" value={String(sale.version)} />
      </div>

      <FormError message={loadError} />

      {distribution.length > 0 && (
        <>
          <h3 className="text-sm font-medium text-muted-foreground pt-2">Distribution</h3>
          <div className="flex flex-col divide-y rounded-lg border bg-card">
            {distribution.map((s) => (
              <div key={s.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{partyNameMap.get(s.party_id) ?? s.party_id}</p>
                  <p className="text-xs text-muted-foreground">
                    {result < 0 ? "Loss share" : "Profit share"}
                  </p>
                </div>
                <Money
                  amount={result < 0 ? -Number(s.amount) : Number(s.amount)}
                  sign
                  className="text-sm font-medium"
                />
              </div>
            ))}
          </div>
        </>
      )}
    </div>
  );
}

function RecordSaleSection({
  carId,
  listedPrice,
  capitalSummary,
}: {
  carId: string;
  listedPrice: number | null;
  capitalSummary: CapitalSummaryRow[];
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  function handleClose() {
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <h2 className="text-sm font-medium text-muted-foreground">Sale</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="sm" />}>Record sale</DialogTrigger>
          <DialogContent className="max-h-[90dvh] overflow-y-auto">
            <DialogHeader>
              <DialogTitle>Record sale</DialogTitle>
            </DialogHeader>
            <SaleForm
              carId={carId}
              capitalSummary={capitalSummary}
              mode="record"
              initialPrice={listedPrice ? String(listedPrice) : ""}
              onDone={handleClose}
            />
          </DialogContent>
        </Dialog>
      </div>
      <p className="text-sm text-muted-foreground">Car has not been sold yet.</p>
    </div>
  );
}

function SaleForm({
  carId,
  capitalSummary,
  mode,
  initialPrice,
  initialBuyer,
  initialSoldOn,
  initialShares,
  initialSplit,
  onDone,
}: {
  carId: string;
  capitalSummary: CapitalSummaryRow[];
  mode: "record" | "edit";
  initialPrice?: string;
  initialBuyer?: string;
  initialSoldOn?: string;
  initialShares?: Record<string, string>;
  initialSplit?: Split;
  onDone: () => void;
}) {
  // Investors as listed, company last (its share is the remainder).
  const parties = capitalSummary
    .filter((r) => Number(r.total_capital) > 0)
    .sort((a, b) => Number(a.party_kind === "company") - Number(b.party_kind === "company"));
  const [salePrice, setSalePrice] = useState(initialPrice ?? "");
  const [buyer, setBuyer] = useState(initialBuyer ?? "");
  const [soldOn, setSoldOn] = useState(initialSoldOn ?? todayIST());
  const [shares, setShares] = useState<Record<string, string>>(initialShares ?? {});
  const [split, setSplit] = useState(initialSplit ?? EMPTY_SPLIT);
  // null until the owner types an entry date; until then the SQL default is shown.
  const [typedEntryDate, setTypedEntryDate] = useState<string | null>(null);
  const [defaultEntry, setDefaultEntry] = useState<{ key: string; date: string; error: string | null } | null>(null);
  // Cost and result for a price, then the preview of the exact share list to be sent.
  const [base, setBase] = useState<{ price: number; data: SalePreview | null; error: string | null } | null>(null);
  const [checked, setChecked] = useState<{ key: string; data: SalePreview | null; error: string | null } | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const price = parseAmount(salePrice) ?? 0;
  const priceError = salePrice.trim() !== "" && parseAmount(salePrice) === null;
  const currentBase = price > 0 && base?.price === price ? base : null;
  const totals = currentBase?.data ?? null;
  const built = !totals
    ? null
    : parties.length > 0
      ? buildSaleShares(parties, shares, totals.result)
      : { shares: [], autoAmount: null, error: null };
  const key = built && !built.error ? JSON.stringify([price, built.shares]) : null;
  const current = key !== null && checked?.key === key ? checked : null;
  const preview = current?.data ?? null;
  const entryKey = mode === "edit" && key !== null && soldOn ? JSON.stringify([key, soldOn]) : null;
  const currentEntry = entryKey !== null && defaultEntry?.key === entryKey ? defaultEntry : null;
  // the last default stays visible while the next one loads
  const entryDate = typedEntryDate ?? defaultEntry?.date ?? "";
  const entryPending = entryKey !== null && typedEntryDate === null && !currentEntry;
  const previewing = (price > 0 && !currentBase) || (key !== null && !current) || entryPending;
  const today = todayIST();

  useEffect(() => {
    if (price <= 0) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const { data, error: rpcErr } = await createClient().rpc("preview_car_sale", {
        p_car_id: carId,
        p_sale_price: price,
        p_shares: [],
      });
      if (!stale) setBase({ price, data: data as unknown as SalePreview | null, error: rpcErr?.message ?? null });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [price, carId]);

  useEffect(() => {
    if (key === null) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const [salePriceToCheck, sharesToCheck] = JSON.parse(key);
      const { data, error: rpcErr } = await createClient().rpc("preview_car_sale", {
        p_car_id: carId,
        p_sale_price: salePriceToCheck,
        p_shares: sharesToCheck,
      });
      if (!stale) setChecked({ key, data: data as unknown as SalePreview | null, error: rpcErr?.message ?? null });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [key, carId]);

  useEffect(() => {
    if (entryKey === null) return;
    let stale = false;
    const timer = setTimeout(async () => {
      const [shareKey, soldOnToCheck] = JSON.parse(entryKey);
      const [salePriceToCheck, sharesToCheck] = JSON.parse(shareKey);
      const { data, error: rpcErr } = await createClient().rpc("edit_sale_entry_date", {
        p_car_id: carId,
        p_sale_price: salePriceToCheck,
        p_sold_on: soldOnToCheck,
        p_shares: sharesToCheck,
      });
      if (!stale) setDefaultEntry({ key: entryKey, date: (data as string | null) ?? "", error: rpcErr?.message ?? null });
    }, 400);
    return () => {
      stale = true;
      clearTimeout(timer);
    };
  }, [entryKey, carId]);

  function updateShare(partyId: string, value: string) {
    setShares((prev) => ({ ...prev, [partyId]: value }));
  }

  const canConfirm = preview !== null && preview.errors.length === 0 && !entryPending;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!built || !canConfirm) return;
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const rpcName = mode === "edit" ? "edit_car_sale" : "record_car_sale";
    const { error: rpcError } = await supabase.rpc(rpcName, {
      p_car_id: carId,
      p_sale_price: price,
      p_buyer: buyer || null,
      p_sold_on: soldOn,
      p_shares: built.shares,
      ...(mode === "edit" && { p_entry_date: entryDate || null }),
      ...(companyReturn === 0
        ? { p_return_cash: 0, p_return_bank: 0 }
        : { p_return_cash: splitValues(split).cash, p_return_bank: splitValues(split).bank }),
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  // Company money in the car plus its share: positive comes back, negative is paid.
  const companyReturn = Number(preview?.company_return ?? 0);

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Sale price</Label>
        <MoneyInput value={salePrice} onChange={(e) => setSalePrice(e.target.value)} required />
        <FormError message={priceError ? "Enter an amount like 4,00,000" : null} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Buyer</Label>
        <Input value={buyer} onChange={(e) => setBuyer(e.target.value)} className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Sold on</Label>
        <Input type="date" value={soldOn} max={today} onChange={(e) => setSoldOn(e.target.value)} required className="text-[16px]" />
      </div>
      {mode === "edit" && (
        <div className="flex flex-col gap-2">
          <Label>Entry date</Label>
          <Input
            type="date"
            value={entryDate}
            max={today}
            onChange={(e) => setTypedEntryDate(e.target.value)}
            required
            className="text-[16px]"
          />
          <p className="text-xs text-muted-foreground">Changed shares are posted on this date.</p>
          <FormError message={currentEntry?.error ?? null} />
        </div>
      )}

      {totals && (
        <div className="rounded-md border p-3 space-y-2 text-sm">
          <div className="flex justify-between">
            <span className="text-muted-foreground">Cost</span>
            <Money amount={totals.cost} />
          </div>
          <div className="flex justify-between font-medium">
            <span>{totals.result >= 0 ? "Profit" : "Loss"}</span>
            <Money amount={totals.result} sign />
          </div>
        </div>
      )}

      {totals && built && parties.length > 0 && (
        <div className="space-y-3">
          <Label>{totals.result >= 0 ? "Profit" : "Loss"} shares</Label>
          {parties.map((p) => {
            const isAuto = p.party_kind === "company";
            const isOver = isAuto && (built.autoAmount ?? 0) < 0;
            const previewParty = preview?.parties.find((pp) => pp.party_id === p.party_id);
            return (
              <div key={p.party_id} className="space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-sm">{p.party_name}</span>
                  <span className="text-xs text-muted-foreground">
                    Capital: <Money amount={Number(p.total_capital)} decimals={false} />
                  </span>
                </div>
                <MoneyInput
                  value={isAuto ? (built.autoAmount ?? 0).toFixed(2) : (shares[p.party_id] ?? "")}
                  onChange={(e) => updateShare(p.party_id, e.target.value)}
                  readOnly={isAuto}
                  aria-invalid={isOver}
                  className={isOver ? "text-destructive" : undefined}
                />
                {previewParty && previewParty.new_free_balance !== null && previewParty.new_free_balance < 0 && (
                  <p className="text-xs text-warning">
                    Free balance after: <Money amount={previewParty.new_free_balance} sign decimals={false} />
                  </p>
                )}
              </div>
            );
          })}
        </div>
      )}

      <FormError message={currentBase?.error ?? built?.error ?? current?.error ?? null} />
      {preview?.errors?.map((msg, i) => (
        <FormError key={i} message={msg} />
      ))}
      {preview?.warnings?.map((msg, i) => (
        <p key={i} className="text-sm text-amber-700 bg-amber-50 dark:text-amber-400 dark:bg-amber-900/20 rounded-md px-3 py-2">{msg}</p>
      ))}

      {companyReturn !== 0 && (
        <div className="space-y-2">
          <div className="flex justify-between text-sm font-medium">
            <span>{companyReturn > 0 ? "Company gets back" : "Company pays"}</span>
            <Money amount={Math.abs(companyReturn)} />
          </div>
          <CashBankSplit total={String(Math.abs(companyReturn))} value={split} onChange={setSplit} />
        </div>
      )}

      <FormError message={error} />
      <Button type="submit" disabled={loading || !canConfirm} className="min-h-[44px]">
        {loading
          ? (mode === "edit" ? "Saving…" : "Recording…")
          : previewing
            ? "Calculating…"
            : (mode === "edit" ? "Save changes" : "Confirm sale")}
      </Button>
    </form>
  );
}
