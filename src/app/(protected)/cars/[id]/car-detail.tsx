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
  LedgerEntry,
  Party,
} from "@/lib/types";
import { formatINR, formatDate } from "@/lib/format";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Separator } from "@/components/ui/separator";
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
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";

const LEDGER_TYPE_LABELS: Record<string, string> = {
  capital_return: "Capital Return",
  profit_share: "Profit Share",
  loss_share: "Loss Share",
  loss_absorbed: "Loss Absorbed",
};

export function CarDetail({
  car,
  contributions,
  expenses,
  capitalSummary,
  parties,
  sale,
  ledgerEntries,
}: {
  car: Car;
  contributions: CarContribution[];
  expenses: CarExpense[];
  capitalSummary: CapitalSummaryRow[];
  parties: Party[];
  sale: CarSale | null;
  ledgerEntries: LedgerEntry[];
}) {
  const partyMap = new Map(parties.map((p) => [p.id, p]));
  const title = [car.year, car.make, car.model].filter(Boolean).join(" ") || car.reg_no || "Car";

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Link
          href="/cars"
          className="inline-flex items-center justify-center rounded-md px-3 h-8 text-sm hover:bg-accent hover:text-accent-foreground"
        >
          &larr; Back
        </Link>
        <div>
          <h1 className="text-xl font-semibold">{title}</h1>
          <p className="text-sm text-muted-foreground">
            {car.reg_no && `${car.reg_no} · `}
            {car.kind === "company_owned" ? "Company Owned" : "Investor Funded"} ·{" "}
            Profit {Number(car.profit_pct_company)}% / Loss {Number(car.loss_pct_company)}%
          </p>
        </div>
        <Badge
          className="ml-auto"
          variant={
            car.status === "Available"
              ? "default"
              : car.status === "Reserved"
                ? "secondary"
                : "destructive"
          }
        >
          {car.status}
        </Badge>
      </div>

      <div className="grid grid-cols-3 gap-4 text-sm">
        <div>
          <span className="text-muted-foreground">Purchase Price</span>
          <p className="font-medium">{formatINR(Number(car.purchase_price))}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Listed Price</span>
          <p className="font-medium">
            {car.listed_price ? formatINR(Number(car.listed_price)) : "—"}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">Purchased On</span>
          <p className="font-medium">{formatDate(car.purchased_on)}</p>
        </div>
      </div>

      <Separator />

      <CapitalSummarySection summary={capitalSummary} />

      {sale ? (
        <>
          <Separator />
          <SaleSection sale={sale} car={car} ledgerEntries={ledgerEntries} partyMap={partyMap} />
        </>
      ) : (
        car.status !== "Sold" && (
          <>
            <Separator />
            <RecordSaleSection carId={car.id} listedPrice={car.listed_price} />
          </>
        )
      )}

      <Separator />

      <ContributionsSection
        carId={car.id}
        contributions={contributions}
        parties={parties}
        partyMap={partyMap}
      />

      <Separator />

      <ExpensesSection
        carId={car.id}
        expenses={expenses}
        parties={parties}
        partyMap={partyMap}
      />
    </div>
  );
}

function SaleSection({
  sale,
  car,
  ledgerEntries,
  partyMap,
}: {
  sale: CarSale;
  car: Car;
  ledgerEntries: LedgerEntry[];
  partyMap: Map<string, Party>;
}) {
  const [loading, setLoading] = useState(false);
  const router = useRouter();

  async function handleRecompute() {
    setLoading(true);
    const supabase = createClient();
    await supabase.rpc("recompute_car_sale", { p_car_id: car.id });
    setLoading(false);
    router.refresh();
  }

  const payoutByParty = new Map<string, number>();
  for (const entry of ledgerEntries) {
    payoutByParty.set(entry.party_id, (payoutByParty.get(entry.party_id) ?? 0) + Number(entry.amount));
  }

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">Sale</h2>
        <Button variant="outline" size="sm" onClick={handleRecompute} disabled={loading}>
          {loading ? "Recomputing…" : "Recompute Distribution"}
        </Button>
      </div>

      <div className="grid grid-cols-4 gap-4 text-sm">
        <div>
          <span className="text-muted-foreground">Sale Price</span>
          <p className="font-medium">{formatINR(Number(sale.sale_price))}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Sold On</span>
          <p className="font-medium">{formatDate(sale.sold_on)}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Buyer</span>
          <p className="font-medium">{sale.buyer ?? "—"}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Version</span>
          <p className="font-medium">{sale.version}</p>
        </div>
      </div>

      <h3 className="text-sm font-semibold mt-4">Payout Summary</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Party</TableHead>
            <TableHead className="text-right">Payout</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {Array.from(payoutByParty.entries()).map(([partyId, payout]) => (
            <TableRow key={partyId}>
              <TableCell className="font-medium">
                {partyMap.get(partyId)?.name ?? partyId}
              </TableCell>
              <TableCell className="text-right">{formatINR(payout)}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <h3 className="text-sm font-semibold mt-4">Ledger Entries</h3>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Party</TableHead>
            <TableHead>Type</TableHead>
            <TableHead className="text-right">Amount</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {ledgerEntries.map((entry) => (
            <TableRow key={entry.id}>
              <TableCell>{partyMap.get(entry.party_id)?.name ?? entry.party_id}</TableCell>
              <TableCell>
                <Badge variant="outline">{LEDGER_TYPE_LABELS[entry.type] ?? entry.type}</Badge>
              </TableCell>
              <TableCell className="text-right">
                <span className={Number(entry.amount) < 0 ? "text-red-600" : ""}>
                  {formatINR(Number(entry.amount))}
                </span>
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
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
        <h2 className="text-lg font-semibold">Sale</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="sm" />}>Record Sale</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Record Sale</DialogTitle>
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

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();
    await supabase.rpc("record_car_sale", {
      p_car_id: carId,
      p_sale_price: parseFloat(salePrice),
      p_buyer: buyer || null,
      p_sold_on: soldOn,
    });
    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Sale Price (₹)</Label>
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={salePrice}
          onChange={(e) => setSalePrice(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Buyer</Label>
        <Input value={buyer} onChange={(e) => setBuyer(e.target.value)} />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Sold On</Label>
        <Input type="date" value={soldOn} onChange={(e) => setSoldOn(e.target.value)} required />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Recording…" : "Confirm Sale"}
      </Button>
    </form>
  );
}

function CapitalSummarySection({ summary }: { summary: CapitalSummaryRow[] }) {
  const grandTotal = summary.reduce((s, r) => s + Number(r.total_capital), 0);

  return (
    <div className="space-y-2">
      <h2 className="text-lg font-semibold">Capital Summary</h2>
      {summary.length === 0 ? (
        <p className="text-sm text-muted-foreground">No contributions or expenses recorded yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Party</TableHead>
              <TableHead className="text-right">Contributions</TableHead>
              <TableHead className="text-right">Expenses Paid</TableHead>
              <TableHead className="text-right">Total Capital</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {summary.map((row) => (
              <TableRow key={row.party_id}>
                <TableCell className="font-medium">
                  {row.party_name}
                  <Badge variant="outline" className="ml-2 text-xs">
                    {row.party_kind}
                  </Badge>
                </TableCell>
                <TableCell className="text-right">
                  {formatINR(Number(row.contributions))}
                </TableCell>
                <TableCell className="text-right">
                  {formatINR(Number(row.expenses))}
                </TableCell>
                <TableCell className="text-right font-medium">
                  {formatINR(Number(row.total_capital))}
                </TableCell>
              </TableRow>
            ))}
            <TableRow className="font-semibold">
              <TableCell>Total</TableCell>
              <TableCell />
              <TableCell />
              <TableCell className="text-right">{formatINR(grandTotal)}</TableCell>
            </TableRow>
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function ContributionsSection({
  carId,
  contributions,
  parties,
  partyMap,
}: {
  carId: string;
  contributions: CarContribution[];
  parties: Party[];
  partyMap: Map<string, Party>;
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
        <h2 className="text-lg font-semibold">Contributions</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="sm" />}>Add</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Contribution</DialogTitle>
            </DialogHeader>
            <ContributionForm carId={carId} parties={parties} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>
      {contributions.length === 0 ? (
        <p className="text-sm text-muted-foreground">No contributions yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Party</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {contributions.map((c) => (
              <TableRow key={c.id}>
                <TableCell>{partyMap.get(c.party_id)?.name ?? "—"}</TableCell>
                <TableCell>{formatDate(c.date)}</TableCell>
                <TableCell className="text-right">{formatINR(Number(c.amount))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function ContributionForm({
  carId,
  parties,
  onDone,
}: {
  carId: string;
  parties: Party[];
  onDone: () => void;
}) {
  const [partyId, setPartyId] = useState(parties[0]?.id ?? "");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();
    await supabase.from("car_contributions").insert({
      car_id: carId,
      party_id: partyId,
      amount: parseFloat(amount),
      date,
    });
    setLoading(false);
    onDone();
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-4">
      <div className="flex flex-col gap-2">
        <Label>Party</Label>
        <Select value={partyId} onValueChange={(v) => v && setPartyId(v)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {parties.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name} ({p.kind})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Amount (₹)</Label>
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : "Add Contribution"}
      </Button>
    </form>
  );
}

function ExpensesSection({
  carId,
  expenses,
  parties,
  partyMap,
}: {
  carId: string;
  expenses: CarExpense[];
  parties: Party[];
  partyMap: Map<string, Party>;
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
        <h2 className="text-lg font-semibold">Expenses</h2>
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger render={<Button size="sm" />}>Add</DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Add Expense</DialogTitle>
            </DialogHeader>
            <ExpenseForm carId={carId} parties={parties} onDone={handleClose} />
          </DialogContent>
        </Dialog>
      </div>
      {expenses.length === 0 ? (
        <p className="text-sm text-muted-foreground">No expenses yet.</p>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Category</TableHead>
              <TableHead>Paid By</TableHead>
              <TableHead>Date</TableHead>
              <TableHead>Note</TableHead>
              <TableHead className="text-right">Amount</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {expenses.map((exp) => (
              <TableRow key={exp.id}>
                <TableCell>{exp.category}</TableCell>
                <TableCell>{partyMap.get(exp.paid_by_party_id)?.name ?? "—"}</TableCell>
                <TableCell>{formatDate(exp.date)}</TableCell>
                <TableCell>{exp.note ?? "—"}</TableCell>
                <TableCell className="text-right">{formatINR(Number(exp.amount))}</TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      )}
    </div>
  );
}

function ExpenseForm({
  carId,
  parties,
  onDone,
}: {
  carId: string;
  parties: Party[];
  onDone: () => void;
}) {
  const [paidBy, setPaidBy] = useState(parties[0]?.id ?? "");
  const [category, setCategory] = useState("");
  const [amount, setAmount] = useState("");
  const [date, setDate] = useState(new Date().toISOString().slice(0, 10));
  const [note, setNote] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    const supabase = createClient();
    await supabase.from("car_expenses").insert({
      car_id: carId,
      paid_by_party_id: paidBy,
      category,
      amount: parseFloat(amount),
      date,
      note: note || null,
    });
    setLoading(false);
    onDone();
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
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Paid By</Label>
        <Select value={paidBy} onValueChange={(v) => v && setPaidBy(v)}>
          <SelectTrigger>
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {parties.map((p) => (
              <SelectItem key={p.id} value={p.id}>
                {p.name} ({p.kind})
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="flex flex-col gap-2">
        <Label>Amount (₹)</Label>
        <Input
          type="number"
          step="0.01"
          min="0.01"
          value={amount}
          onChange={(e) => setAmount(e.target.value)}
          required
        />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Date</Label>
        <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
      </div>
      <div className="flex flex-col gap-2">
        <Label>Note</Label>
        <Input value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      <Button type="submit" disabled={loading}>
        {loading ? "Saving…" : "Add Expense"}
      </Button>
    </form>
  );
}
