"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { createClient } from "@/lib/supabase/client";
import type { InvestorFreeBalance } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ArrowLeft, Plus, Trash2 } from "lucide-react";
import { PageHeader, MoneyInput, Money, FormSection, FormError } from "@/components/app";
import { formatINR, parseINR, todayIST } from "@/lib/format";
import { CashBankSplit, EMPTY_SPLIT, splitValues } from "@/components/cash-bank-split";

interface FundingRow {
  key: number;
  partyId: string;
  amount: string;
}

interface Props {
  company: { id: string; name: string };
  investors: InvestorFreeBalance[];
}

export function NewCarForm({ company, investors }: Props) {
  const router = useRouter();
  const [regNo, setRegNo] = useState("");
  const [make, setMake] = useState("");
  const [model, setModel] = useState("");
  const [year, setYear] = useState("");
  const [purchasePrice, setPurchasePrice] = useState("");
  const [listedPrice, setListedPrice] = useState("");
  const [purchasedOn, setPurchasedOn] = useState(
    todayIST()
  );
  const [funding, setFunding] = useState<FundingRow[]>([
    { key: 0, partyId: company.id, amount: "" },
  ]);
  const [companySplit, setCompanySplit] = useState(EMPTY_SPLIT);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nextKey = funding.reduce((max, r) => Math.max(max, r.key), 0) + 1;

  const price = parseINR(purchasePrice);
  const fundedTotal = funding.reduce(
    (sum, r) => sum + parseINR(r.amount),
    0
  );
  const remaining = price - fundedTotal;

  const usedInvestorIds = new Set(
    funding.filter((r) => r.partyId !== company.id).map((r) => r.partyId)
  );
  const availableInvestors = investors.filter(
    (inv) => !usedInvestorIds.has(inv.party_id)
  );

  function addInvestorRow() {
    if (availableInvestors.length === 0) return;
    setFunding([
      ...funding,
      { key: nextKey, partyId: availableInvestors[0].party_id, amount: "" },
    ]);
  }

  function removeRow(key: number) {
    setFunding(funding.filter((r) => r.key !== key));
  }

  function updateRow(key: number, field: "partyId" | "amount", value: string) {
    setFunding(
      funding.map((r) => (r.key === key ? { ...r, [field]: value } : r))
    );
  }

  function fillCompanyRemainder() {
    setFunding(
      funding.map((r) =>
        r.partyId === company.id
          ? { ...r, amount: remaining > 0 ? String(remaining + parseINR(r.amount)) : r.amount }
          : r
      )
    );
  }

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);

    const supabase = createClient();
    const carData = {
      reg_no: regNo || null,
      make: make || null,
      model: model || null,
      year: year ? parseInt(year) : null,
      purchase_price: parseINR(purchasePrice),
      listed_price: listedPrice ? parseINR(listedPrice) : null,
      purchased_on: purchasedOn,
    };

    const { cash, bank } = splitValues(companySplit);
    const fundingData = funding
      .filter((r) => parseINR(r.amount) > 0)
      .map((r) => ({
        party_id: r.partyId,
        amount: parseINR(r.amount),
        ...(r.partyId === company.id && cash !== null && { cash, bank }),
      }));

    const { data, error: rpcError } = await supabase.rpc("create_car", {
      p_car: carData,
      p_funding: fundingData,
    });

    setLoading(false);
    if (rpcError) {
      setError(rpcError.message);
    } else {
      router.push(`/cars/${data}`);
    }
  }

  function getInvestorFree(partyId: string): number {
    return Number(investors.find((i) => i.party_id === partyId)?.free_balance ?? 0);
  }

  const companyRow = funding.find((r) => r.partyId === company.id);
  const investorRows = funding.filter((r) => r.partyId !== company.id);

  return (
    <div className="space-y-6 max-w-lg">
      <div className="flex items-center gap-3">
        <Link href="/cars" className="text-muted-foreground hover:text-foreground">
          <ArrowLeft size={20} />
        </Link>
        <PageHeader title="Add car" className="flex-1" />
      </div>

      <form onSubmit={handleSubmit} className="flex flex-col gap-6">
        <FormSection title="Car details">
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Registration no.</Label>
              <Input value={regNo} onChange={(e) => setRegNo(e.target.value)} className="text-[16px]" />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Year</Label>
              <Input
                type="number"
                value={year}
                onChange={(e) => setYear(e.target.value)}
                className="text-[16px]"
              />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Make</Label>
              <Input value={make} onChange={(e) => setMake(e.target.value)} className="text-[16px]" />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Model</Label>
              <Input value={model} onChange={(e) => setModel(e.target.value)} className="text-[16px]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <Label>Purchase price</Label>
              <MoneyInput
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(e.target.value)}
                required
              />
            </div>
            <div className="flex flex-col gap-2">
              <Label>Listed price</Label>
              <MoneyInput
                value={listedPrice}
                onChange={(e) => setListedPrice(e.target.value)}
              />
            </div>
          </div>
          <div className="flex flex-col gap-2">
            <Label>Purchased on</Label>
            <Input
              type="date"
              value={purchasedOn}
              onChange={(e) => setPurchasedOn(e.target.value)}
              required
              className="text-[16px]"
            />
          </div>
        </FormSection>

        <FormSection title="Funding">
          <p className="text-xs text-muted-foreground -mt-2">
            Who paid for this car? Must add up to the purchase price.
          </p>

          {/* Company row */}
          {companyRow && (
            <div className="flex items-end gap-2">
              <div className="flex flex-col gap-1 flex-1">
                <Label className="text-xs">{company.name} (Company)</Label>
                <MoneyInput
                  value={companyRow.amount}
                  onChange={(e) => updateRow(companyRow.key, "amount", e.target.value)}
                />
              </div>
              {remaining > 0 && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="text-xs whitespace-nowrap"
                  onClick={fillCompanyRemainder}
                >
                  Fill {formatINR(remaining, false)}
                </Button>
              )}
            </div>
          )}

          {companyRow && parseINR(companyRow.amount) > 0 && (
            <CashBankSplit total={companyRow.amount} value={companySplit} onChange={setCompanySplit} />
          )}

          {/* Investor rows */}
          {investorRows.map((row) => {
            const free = getInvestorFree(row.partyId);
            return (
              <div key={row.key} className="flex items-end gap-2">
                <div className="flex flex-col gap-1 flex-1">
                  <Label className="text-xs">Investor</Label>
                  <Select
                    value={row.partyId}
                    onValueChange={(v) => v && updateRow(row.key, "partyId", v)}
                  >
                    <SelectTrigger className="text-[16px]">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent className="z-[60]">
                      {investors
                        .filter(
                          (inv) =>
                            inv.party_id === row.partyId ||
                            !usedInvestorIds.has(inv.party_id)
                        )
                        .map((inv) => (
                          <SelectItem key={inv.party_id} value={inv.party_id}>
                            {inv.party_name} ({formatINR(Number(inv.free_balance), false)} free)
                          </SelectItem>
                        ))}
                    </SelectContent>
                  </Select>
                </div>
                <div className="flex flex-col gap-1 w-32">
                  <Label className="text-xs">Amount</Label>
                  <MoneyInput
                    value={row.amount}
                    onChange={(e) => updateRow(row.key, "amount", e.target.value)}
                  />
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  onClick={() => removeRow(row.key)}
                >
                  <Trash2 size={14} />
                </Button>
                {free > 0 && (
                  <span className="text-xs text-muted-foreground whitespace-nowrap pb-2">
                    max <Money amount={free} decimals={false} className="text-xs" />
                  </span>
                )}
              </div>
            );
          })}

          {availableInvestors.length > 0 && (
            <Button type="button" variant="outline" size="sm" onClick={addInvestorRow}>
              <Plus size={14} className="mr-1" />
              Add investor
            </Button>
          )}

          {/* Funding summary */}
          {price > 0 && (
            <div className="flex items-center justify-between rounded-md border px-3 py-2 text-sm">
              <span>
                Funded: <Money amount={fundedTotal} decimals={false} />
              </span>
              <span className={remaining !== 0 ? "text-destructive font-medium" : "text-success font-medium"}>
                {remaining === 0
                  ? "Exact match"
                  : remaining > 0
                    ? `₹${formatINR(remaining, false).replace("₹", "")} remaining`
                    : `₹${formatINR(Math.abs(remaining), false).replace("₹", "")} over`}
              </span>
            </div>
          )}
        </FormSection>

        <FormError message={error} />

        <Button type="submit" disabled={loading} className="min-h-[44px]">
          {loading ? "Creating…" : "Create car"}
        </Button>
      </form>
    </div>
  );
}
