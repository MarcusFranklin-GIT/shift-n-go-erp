"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";
import type {
  Car,
  CarContribution,
  CarExpense,
  CarSale,
  CapitalSummaryRow,
  InvestorFreeBalance,
  LedgerEntry,
  Party,
} from "@/lib/types";
import { formatINR, formatDate } from "@/lib/format";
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
import { PageHeader, Money, MoneyInput, StatusChip, StatCard } from "@/components/app";

const LEDGER_TYPE_LABELS: Record<string, string> = {
  capital_in: "Capital In",
  capital_return: "Capital Return",
  profit_share: "Profit Share",
  loss_share: "Loss Share",
  loss_absorbed: "Loss Absorbed",
  deposit: "Deposit",
  withdrawal: "Withdrawal",
};

export function CarDetail({
  car,
  contributions,
  expenses,
  capitalSummary,
  company,
  investors,
  sale,
  ledgerEntries,
}: {
  car: Car;
  contributions: CarContribution[];
  expenses: CarExpense[];
  capitalSummary: CapitalSummaryRow[];
  company: Party;
  investors: InvestorFreeBalance[];
  sale: CarSale | null;
  ledgerEntries: LedgerEntry[];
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
        <SaleSection sale={sale} ledgerEntries={ledgerEntries} capitalSummary={capitalSummary} />
      ) : (
        !isSold && <RecordSaleSection carId={car.id} listedPrice={car.listed_price} />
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
          <DialogContent>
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
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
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
      p_amount: parseFloat(amount),
      p_date: date,
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <p className="text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">{error}</p>
      )}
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
            <DialogContent>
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
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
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
      p_amount: parseFloat(amount),
      p_date: date,
      p_note: note || null,
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <p className="text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">{error}</p>
      )}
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
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Saving…" : "Add expense"}
      </Button>
    </form>
  );
}

function SaleSection({
  sale,
  ledgerEntries,
  capitalSummary,
}: {
  sale: CarSale;
  ledgerEntries: LedgerEntry[];
  capitalSummary: CapitalSummaryRow[];
}) {
  const partyNameMap = new Map<string, string>();
  for (const row of capitalSummary) partyNameMap.set(row.party_id, row.party_name);

  const payoutByParty = new Map<string, number>();
  for (const entry of ledgerEntries) {
    payoutByParty.set(entry.party_id, (payoutByParty.get(entry.party_id) ?? 0) + Number(entry.amount));
  }

  return (
    <div className="space-y-3">
      <h2 className="text-sm font-medium text-muted-foreground">Sale</h2>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Sale price" value={<Money amount={Number(sale.sale_price)} />} />
        <StatCard label="Sold on" value={formatDate(sale.sold_on)} />
        <StatCard label="Buyer" value={sale.buyer ?? "—"} />
        <StatCard label="Version" value={String(sale.version)} />
      </div>

      {ledgerEntries.length > 0 && (
        <>
          <h3 className="text-sm font-medium text-muted-foreground pt-2">Distribution</h3>
          <div className="flex flex-col divide-y rounded-lg border bg-card">
            {ledgerEntries.map((entry) => (
              <div key={entry.id} className="flex items-center justify-between px-4 py-3">
                <div>
                  <p className="text-sm font-medium">{partyNameMap.get(entry.party_id) ?? entry.party_id}</p>
                  <p className="text-xs text-muted-foreground">
                    {LEDGER_TYPE_LABELS[entry.type] ?? entry.type}
                  </p>
                </div>
                <Money amount={Number(entry.amount)} sign className="text-sm font-medium" />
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
}: {
  carId: string;
  listedPrice: number | null;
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
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record sale</DialogTitle>
            </DialogHeader>
            <SaleForm carId={carId} listedPrice={listedPrice} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>
      <p className="text-sm text-muted-foreground">Car has not been sold yet.</p>
    </div>
  );
}

function SaleForm({
  carId,
  listedPrice,
  onDone,
}: {
  carId: string;
  listedPrice: number | null;
  onDone: () => void;
}) {
  const [salePrice, setSalePrice] = useState(listedPrice ? String(listedPrice) : "");
  const [buyer, setBuyer] = useState("");
  const [soldOn, setSoldOn] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const supabase = createClient();
    const { error: rpcError } = await supabase.rpc("record_car_sale", {
      p_car_id: carId,
      p_sale_price: parseFloat(salePrice),
      p_buyer: buyer || null,
      p_sold_on: soldOn,
    });
    setLoading(false);
    if (rpcError) setError(rpcError.message);
    else onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      {error && (
        <p className="text-sm text-destructive bg-destructive/10 rounded-md px-3 py-2">{error}</p>
      )}
      <div className="flex flex-col gap-2">
        <Label>Sale price</Label>
        <MoneyInput
          value={salePrice}
          onChange={(e) => setSalePrice(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Buyer</Label>
        <Input value={buyer} onChange={(e) => setBuyer(e.target.value)} className="text-[16px]" />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Sold on</Label>
        <Input type="date" value={soldOn} onChange={(e) => setSoldOn(e.target.value)} required className="text-[16px]" />
      </div>
      <Button type="submit" disabled={loading} className="min-h-[44px]">
        {loading ? "Recording…" : "Confirm sale"}
      </Button>
    </form>
  );
}
