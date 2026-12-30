"use client"

import {
  Button,
  Checkbox,
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  EmptyState,
  LoadingState,
  Stack,
  Text,
  Toolbar,
} from "@osutourney/ui"
import { CatalogSearch } from "@/features/catalogs/catalog-search"
import { EditionPageChrome } from "@/features/dashboard/edition-page-chrome"
import { rowUserAvatar, rowUserCountry, rowUserDisplayName } from "@/components/entity"
import { FilterSelect, ListCount, ListFilters } from "@/components/list-filters"
import { ListPagination } from "@/components/list-pagination"
import { StaffMemberCard } from "@/components/staff-member-card"
import { StaffRoleChecklist } from "@/features/dashboard/staff-role-checklist"
import { humanizeOptionLabel } from "@/features/ops/ops-rows"
import { rolesOf } from "@/features/staff/staff-model"
import type { StaffPageModel } from "@/features/staff/use-staff-page"

export function StaffView({ model }: { model: StaffPageModel }) {
  const {
    t,
    staffBase,
    filters,
    paging,
    userId,
    setUserId,
    userLabel,
    setUserLabel,
    createRoles,
    setCreateRoles,
    createOpen,
    setCreateOpen,
    editRow,
    setEditRow,
    editRoles,
    setEditRoles,
    editActive,
    setEditActive,
    query,
    page,
    all,
    canMutateRow,
    create,
    saveEdit,
    approve,
    reject,
    roleOptions,
    rows,
    pendingCount,
    openEdit,
    menuFor,
  } = model

  return (
    <EditionPageChrome
      title={t("dashboard:staff.title")}
      description={t("dashboard:staff.description")}
      actions={<Button onClick={() => setCreateOpen(true)}>{t("dashboard:staff.addStaff")}</Button>}
    >
      <Stack spacing="loose">
        {pendingCount > 0 ? (
          <Text muted>{t("dashboard:staff.pendingCount", { count: pendingCount })}</Text>
        ) : null}
        <ListFilters
          search={filters.values.q}
          onSearchChange={(q) => filters.set({ q })}
          searchPlaceholder={t("dashboard:staff.searchPlaceholder")}
          activeCount={filters.activeCount}
          onClear={filters.clear}
        >
          <FilterSelect
            label={t("dashboard:rows.role")}
            value={filters.values.role}
            onChange={(role) => filters.set({ role })}
            options={roleOptions}
          />
          <FilterSelect
            label={t("dashboard:common.colStatus")}
            value={filters.values.status}
            onChange={(status) => filters.set({ status })}
            options={[
              { value: "active", label: t("dashboard:ops.statusActive") },
              { value: "pending", label: t("dashboard:staff.statusPending") },
              { value: "inactive", label: t("dashboard:ops.statusInactive") },
            ]}
          />
        </ListFilters>

        {query.isLoading ? <LoadingState /> : null}
        {query.isError ? (
          <EmptyState title={t("dashboard:list.loadFailed")}>
            <Button variant="outline" onClick={() => query.refetch()}>
              {t("dashboard:list.retry")}
            </Button>
          </EmptyState>
        ) : null}
        {!query.isLoading && !query.isError && all.length === 0 ? (
          <EmptyState title={t("dashboard:staff.empty")}>
            <Button onClick={() => setCreateOpen(true)}>{t("dashboard:staff.addStaff")}</Button>
          </EmptyState>
        ) : null}
        {page.meta.total > 0 ? <ListCount shown={rows.length} total={page.meta.total} /> : null}
        {all.length > 0 && rows.length === 0 ? (
          <EmptyState title={t("dashboard:list.emptyFiltered")}>
            <Button variant="outline" onClick={filters.clear}>
              {t("dashboard:list.clearFilters")}
            </Button>
          </EmptyState>
        ) : null}

        <div className="staff-member-grid">
          {rows.map((row) => {
            const pending = row.active === false
            const mutable = canMutateRow(row)
            const busy =
              (approve.isPending && approve.variables === row) ||
              (reject.isPending && reject.variables === row)
            return (
              <StaffMemberCard
                key={String(row.id)}
                name={rowUserDisplayName(row)}
                avatarUrl={rowUserAvatar(row)}
                country={rowUserCountry(row)}
                rolesLabel={rolesOf(row).map(humanizeOptionLabel).join(", ")}
                pending={pending}
                openHref={`${staffBase}/${row.id}`}
                busy={busy}
                canMutate={mutable}
                onApprove={() => approve.mutate(row)}
                onReject={() => reject.mutate(row)}
                onEdit={() => openEdit(row)}
                menuActions={menuFor(row)}
              />
            )
          })}
        </div>
        <ListPagination
          page={page.meta.page}
          limit={page.meta.limit}
          total={page.meta.total}
          pages={page.meta.pages}
          shown={rows.length}
          disabled={query.isFetching}
          onPageChange={paging.setPage}
          onLimitChange={paging.setLimit}
        />
      </Stack>

      <Dialog open={createOpen} onOpenChange={setCreateOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{t("dashboard:staff.addStaff")}</DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <CatalogSearch
              resource="users"
              placeholder={t("dashboard:staff.userToAdd")}
              valueLabel={userLabel}
              onSelect={(item) => {
                setUserId(String(item.id))
                setUserLabel(String(item.label ?? item.username ?? item.name ?? item.id))
              }}
            />
            <Text style={{ fontWeight: 600 }}>{t("dashboard:common.colRole")}</Text>
            <StaffRoleChecklist value={createRoles} onChange={setCreateRoles} />
            <Toolbar>
              <Button disabled={!userId} loading={create.isPending} onClick={() => create.mutate()}>
                {t("dashboard:staff.addStaff")}
              </Button>
              <Button variant="outline" onClick={() => setCreateOpen(false)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>

      <Dialog open={editRow !== null} onOpenChange={(open) => !open && setEditRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>
              {t("dashboard:common.edit")} · {editRow ? rowUserDisplayName(editRow) : ""}
            </DialogTitle>
          </DialogHeader>
          <Stack spacing="loose">
            <label className="discord-setup-editor__row" style={{ border: "none", padding: 0 }}>
              <Checkbox
                checked={editActive}
                onCheckedChange={(checked) => setEditActive(checked === true)}
              />
              <Text>{t("dashboard:ops.statusActive")}</Text>
            </label>
            <Text style={{ fontWeight: 600 }}>{t("dashboard:common.colRole")}</Text>
            <StaffRoleChecklist value={editRoles} onChange={setEditRoles} />
            <Toolbar>
              <Button disabled={!editRoles.length} loading={saveEdit.isPending} onClick={() => saveEdit.mutate()}>
                {t("dashboard:common.save")}
              </Button>
              <Button variant="outline" onClick={() => setEditRow(null)}>
                {t("dashboard:common.cancel")}
              </Button>
            </Toolbar>
          </Stack>
        </DialogContent>
      </Dialog>
    </EditionPageChrome>
  )
}
