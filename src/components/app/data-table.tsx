import Link from "next/link";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { toneSurface, type Tone } from "@/lib/tones";
import { cn } from "@/lib/utils";
import { EmptyState } from "./empty-state";
import { ListCard } from "./list-card";

export interface DataTableColumn<T> {
  key: string;
  header: React.ReactNode;
  cell: (row: T) => React.ReactNode;
  /** Use "right" for money and counts. */
  align?: "left" | "right";
  /** Place on the phone card. Default: first column "title", others "meta". */
  mobile?: "title" | "subtitle" | "meta" | "value" | "badge" | "hidden";
  className?: string;
}

interface DataTableProps<T> {
  columns: DataTableColumn<T>[];
  rows: T[];
  getRowKey: (row: T) => string;
  emptyMessage: React.ReactNode;
  emptyAction?: React.ReactNode;
  rowHref?: (row: T) => string;
  /** Needs a client component parent. Ignored when rowHref is set. */
  onRowClick?: (row: T) => void;
  rowActions?: (row: T) => React.ReactNode;
  rowTone?: (row: T) => Tone;
  /** Accessible name of the table and card list. */
  label?: string;
  className?: string;
}

const linkClass =
  "rounded-sm text-left font-medium underline-offset-4 outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50";

export function DataTable<T>({
  columns,
  rows,
  getRowKey,
  emptyMessage,
  emptyAction,
  rowHref,
  onRowClick,
  rowActions,
  rowTone,
  label,
  className,
}: DataTableProps<T>) {
  if (rows.length === 0) {
    return <EmptyState message={emptyMessage} action={emptyAction} className={className} />;
  }

  const roleOf = (column: DataTableColumn<T>, index: number) =>
    column.mobile ?? (index === 0 ? "title" : "meta");
  const slot = (role: DataTableColumn<T>["mobile"]) =>
    columns.filter((column, index) => roleOf(column, index) === role);
  const titles = slot("title");
  const subtitles = slot("subtitle");
  const metas = slot("meta");
  const values = slot("value");
  const badges = slot("badge");

  const stack = (list: DataTableColumn<T>[], row: T) =>
    list.length === 0
      ? undefined
      : list.map((column) => (
          <span key={column.key} className="block">
            {column.cell(row)}
          </span>
        ));

  return (
    <div className={className}>
      <ul aria-label={label} className="flex flex-col gap-2 lg:hidden">
        {rows.map((row) => (
          <li key={getRowKey(row)}>
            <ListCard
              title={stack(titles, row)}
              subtitle={stack(subtitles, row)}
              meta={
                metas.length === 0
                  ? undefined
                  : metas.map((column) => (
                      <span key={column.key} className="block">
                        {column.header}: {column.cell(row)}
                      </span>
                    ))
              }
              value={stack(values, row)}
              badge={stack(badges, row)}
              href={rowHref?.(row)}
              onClick={onRowClick ? () => onRowClick(row) : undefined}
              tone={rowTone?.(row)}
              actions={rowActions?.(row)}
            />
          </li>
        ))}
      </ul>

      <div className="hidden overflow-hidden rounded-xl border bg-card shadow-sm lg:block print:overflow-visible">
        <Table aria-label={label}>
          <TableHeader>
            <TableRow>
              {columns.map((column) => (
                <TableHead
                  key={column.key}
                  className={cn("px-3", column.align === "right" && "text-right", column.className)}
                >
                  {column.header}
                </TableHead>
              ))}
              {rowActions && (
                <TableHead className="px-3 text-right">
                  <span className="sr-only">Actions</span>
                </TableHead>
              )}
            </TableRow>
          </TableHeader>
          <TableBody>
            {rows.map((row) => (
              <TableRow key={getRowKey(row)} className={cn(rowTone && toneSurface[rowTone(row)])}>
                {columns.map((column, index) => (
                  <TableCell
                    key={column.key}
                    className={cn(
                      "px-3",
                      column.align === "right" && "text-right tabular-nums",
                      column.className,
                    )}
                  >
                    {index === 0 && rowHref ? (
                      <Link href={rowHref(row)} className={linkClass}>
                        {column.cell(row)}
                      </Link>
                    ) : index === 0 && onRowClick ? (
                      <button type="button" onClick={() => onRowClick(row)} className={linkClass}>
                        {column.cell(row)}
                      </button>
                    ) : (
                      column.cell(row)
                    )}
                  </TableCell>
                ))}
                {rowActions && (
                  <TableCell className="px-3">
                    {/* Wraps only when the table is short of width. */}
                    <div className="flex flex-wrap justify-end gap-2">{rowActions(row)}</div>
                  </TableCell>
                )}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </div>
  );
}
