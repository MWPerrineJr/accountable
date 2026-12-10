import {
  columnFilteringFeature,
  createFilteredRowModel,
  createPaginatedRowModel,
  createSortedRowModel,
  filterFn_includesString,
  globalFilteringFeature,
  rowPaginationFeature,
  rowSortingFeature,
  sortFn_basic,
  sortFn_text,
  tableFeatures,
  useTable,
  type PaginationState,
  type SortingState,
} from '@tanstack/react-table'
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, MoreHorizontal } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { EmptyState } from '@/components/EmptyState'
import { Button } from '@/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { cn } from '@/lib/utils'

const PAGE_SIZE = 50

const features = tableFeatures({
  rowSortingFeature,
  columnFilteringFeature,
  globalFilteringFeature,
  rowPaginationFeature,
  filteredRowModel: createFilteredRowModel(),
  sortedRowModel: createSortedRowModel(),
  paginatedRowModel: createPaginatedRowModel(),
  sortFns: { text: sortFn_text, basic: sortFn_basic },
  filterFns: { includesString: filterFn_includesString },
})

export type Column<T> = {
  id: string
  header: string
  /** The value to sort and search by. Numbers sort as numbers and aren't searched. */
  value: (row: T) => string | number
  /** What to sort by, when it isn't the value, such as a stage's place in the pipeline. */
  sortValue?: (row: T) => number
  /** What the cell shows, when it isn't the value as it is. */
  cell?: (row: T) => ReactNode
  numeric?: boolean
  className?: string
}

/**
 * A table with search, sorting on every heading and 50-row pages. Search and sort apply to
 * every row, not just the page shown.
 */
export function DataTable<T extends { id: number }>({
  rows,
  columns,
  search,
  label,
  onOpen,
  onEdit,
  onDelete,
  rowClassName,
  empty,
}: {
  rows: T[]
  columns: Column<T>[]
  search: string
  label: string
  onOpen: (row: T) => void
  onEdit: (row: T) => void
  onDelete: (row: T) => void
  rowClassName?: (row: T) => string
  empty: ReactNode
}) {
  const [sorting, setSorting] = useState<SortingState>([])
  const [pagination, setPagination] = useState<PaginationState>({
    pageIndex: 0,
    pageSize: PAGE_SIZE,
  })

  // A new search starts again from the first page. Done during render, not in an effect,
  // so the table never shows the old page of the new results.
  const [searchedFor, setSearchedFor] = useState(search)
  if (searchedFor !== search) {
    setSearchedFor(search)
    setPagination((p) => ({ ...p, pageIndex: 0 }))
  }

  const columnDefs = useMemo(
    () =>
      columns.map((column) => ({
        id: column.id,
        header: column.header,
        accessorFn: column.value,
        sortFn: column.sortValue
          ? (a: { original: T }, b: { original: T }) =>
              column.sortValue!(a.original) - column.sortValue!(b.original)
          : column.numeric
            ? ('basic' as const)
            : ('text' as const),
        enableGlobalFilter: !column.numeric,
      })),
    [columns],
  )

  const table = useTable({
    features,
    columns: columnDefs,
    data: rows,
    getRowId: (row) => String(row.id),
    globalFilterFn: 'includesString',
    autoResetPageIndex: false,
    state: { sorting, pagination, globalFilter: search },
    onSortingChange: setSorting,
    onPaginationChange: setPagination,
  })

  const byId = useMemo(() => new Map(columns.map((c) => [c.id, c])), [columns])
  const total = table.getPrePaginatedRowModel().rows.length
  const first = pagination.pageIndex * PAGE_SIZE
  const pageRows = table.getRowModel().rows

  return (
    <div className="overflow-hidden rounded-[14px] bg-panel">
      {/* relative, so screen-reader labels inside stay within the scroll box, not the page. */}
      <div className="relative overflow-x-auto">
        <table className="w-full text-left" aria-label={label}>
          <thead>
            {table.getHeaderGroups().map((group) => (
              <tr key={group.id} className="border-b border-lines">
                {group.headers.map((header) => {
                  const sorted = header.column.getIsSorted()
                  const column = byId.get(header.column.id)
                  return (
                    <th
                      key={header.id}
                      scope="col"
                      aria-sort={
                        sorted ? (sorted === 'asc' ? 'ascending' : 'descending') : undefined
                      }
                      className={cn(
                        'px-4 py-3 text-xs font-medium whitespace-nowrap text-muted-text first:pl-6',
                        column?.numeric && 'text-right',
                      )}
                    >
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className={cn(
                          'inline-flex items-center gap-1 hover:text-ink',
                          sorted && 'text-ink',
                        )}
                      >
                        {column?.header}
                        {sorted === 'asc' && <ArrowUp className="size-3.5" aria-hidden />}
                        {sorted === 'desc' && <ArrowDown className="size-3.5" aria-hidden />}
                      </button>
                    </th>
                  )
                })}
                <th className="w-12 pr-4">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            ))}
          </thead>
          <tbody>
            {pageRows.map((row) => (
              <tr
                key={row.id}
                onClick={() => onOpen(row.original)}
                className={cn(
                  'cursor-pointer border-b border-lines last:border-0 hover:bg-page/60',
                  rowClassName?.(row.original),
                )}
              >
                {columns.map((column) => (
                  <td
                    key={column.id}
                    className={cn(
                      'px-4 py-3 first:pl-6',
                      column.numeric && 'num text-right whitespace-nowrap',
                      column.className,
                    )}
                  >
                    {column.cell ? column.cell(row.original) : column.value(row.original)}
                  </td>
                ))}
                <td className="pr-4 text-right" onClick={(event) => event.stopPropagation()}>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Actions for row ${row.id}`}
                      >
                        <MoreHorizontal />
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="end">
                      <DropdownMenuItem onSelect={() => onEdit(row.original)}>
                        Edit
                      </DropdownMenuItem>
                      <DropdownMenuItem
                        className="text-alert-text focus:text-alert-text"
                        onSelect={() => onDelete(row.original)}
                      >
                        Delete
                      </DropdownMenuItem>
                    </DropdownMenuContent>
                  </DropdownMenu>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {pageRows.length === 0 && <EmptyState>{empty}</EmptyState>}
      <div className="flex items-center justify-between border-t border-lines px-6 py-3 text-xs text-muted-text">
        <span>
          {total === 0
            ? 'Showing 0'
            : `Showing ${(first + 1).toLocaleString()}–${Math.min(first + PAGE_SIZE, total).toLocaleString()} of ${total.toLocaleString()}`}
        </span>
        <div className="flex gap-1">
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Previous page"
            disabled={!table.getCanPreviousPage()}
            onClick={() => table.previousPage()}
          >
            <ChevronLeft />
          </Button>
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Next page"
            disabled={!table.getCanNextPage()}
            onClick={() => table.nextPage()}
          >
            <ChevronRight />
          </Button>
        </div>
      </div>
    </div>
  )
}
