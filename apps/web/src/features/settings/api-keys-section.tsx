import '@osutourney/i18n/dashboard';
import { Button, IconButton, Input, Panel, Section, Stack, Text, Toolbar } from '@osutourney/ui';
import { IconCopy, IconPlus, IconRefresh, IconTrash } from '@tabler/icons-react';
import { DataTable } from '@/components/data-table';
import { formatDate, formatDateTime } from '@/lib/format-date';
import '../../app/[lng]/settings/settings.css';
import type { UseQueryResult } from '@tanstack/react-query';
import type { ApiKeyRow } from '@osutourney/api-client';
import type { UseMutationResult } from '@tanstack/react-query';
import { StatusChip } from "@/components/status-chip"

export function ApiKeysSection({
  t,
  activeKeys,
  keysOpen,
  setKeysOpen,
  openCreateKey,
  createdKey,
  copyCreatedKey,
  setCreatedKey,
  keys,
  keyRows,
  guildNameById,
  lng,
  regenerateKey,
  confirmKeyAction,
  revokeKey,
}: {
  t: (key: string, vars?: Record<string, string | number> | undefined) => string;
  activeKeys: number;
  keysOpen: boolean;
  setKeysOpen: React.Dispatch<React.SetStateAction<boolean>>;
  openCreateKey: () => void;
  createdKey: string | null;
  copyCreatedKey: () => Promise<void>;
  setCreatedKey: React.Dispatch<React.SetStateAction<string | null>>;
  keys: UseQueryResult<ApiKeyRow[], Error>;
  keyRows: Record<string, unknown>[];
  guildNameById: Map<string, string>;
  lng: string;
  regenerateKey: UseMutationResult<{ id: string; key: string; }, Error, number, unknown>;
  confirmKeyAction: (kind: "regenerate" | "revoke", id: number) => Promise<void>;
  revokeKey: UseMutationResult<ApiKeyRow, Error, number, unknown>;
}) {
  return (
    <Section
      title={t("settings.keys")}
      hint={t("settings.createKeyDesc")}
      badge={activeKeys > 0 ? String(activeKeys) : undefined}
      collapsible
      open={keysOpen}
      onOpenChange={setKeysOpen}
      actions={
        <Button size="sm" variant="outline" onClick={openCreateKey}>
          <IconPlus size={16} />
          {t("settings.createKey")}
        </Button>
      }
    >
      <Stack spacing="loose">
        {createdKey ? (
          <Panel variant="muted" tight>
            <Stack spacing="tight">
              <Text style={{ fontWeight: 600 }}>{t("settings.newKeyTitle")}</Text>
              <Text muted>{t("settings.copyOnce")}</Text>
              <Toolbar>
                <Input readOnly value={createdKey} onFocus={(e) => e.currentTarget.select()} />
                <Button size="sm" variant="outline" onClick={() => void copyCreatedKey()}>
                  <IconCopy size={16} />
                  {t("settings.copy")}
                </Button>
                <Button size="sm" onClick={() => setCreatedKey(null)}>
                  {t("settings.dismiss")}
                </Button>
              </Toolbar>
            </Stack>
          </Panel>
        ) : null}
        <DataTable
          loading={keys.isLoading}
          rows={keyRows}
          emptyTitle={t("settings.noKeys")}
          columns={[
            {
              key: "name",
              header: t("common.name"),
              cell: (row) => (
                <span className="user-settings__key-name">
                  {String(row.name ?? row.id)}
                  {row.revoked ? <StatusChip status="revoked" label={t("settings.keyRevoked")} /> : null}
                </span>
              ),
            },
            {
              key: "guild_id",
              header: t("settings.keyGuildCol"),
              cell: (row) => {
                const gid = String(row.guild_id ?? "")
                if (!gid) return "—"
                return guildNameById.get(gid) || gid
              },
            },
            {
              key: "access_mode",
              header: t("settings.keyModeCol"),
              cell: (row) =>
                row.access_mode === "write" ? t("settings.keyAccessWrite") : t("settings.keyAccessRead"),
            },
            {
              key: "tournament_ids",
              header: t("settings.keyScopeCol"),
              cell: (row) => {
                const ids = row.tournament_ids
                if (ids == null) return t("settings.keyScopeAll")
                if (Array.isArray(ids)) return String(ids.length)
                return "—"
              },
            },
            {
              key: "lastUsedAt",
              header: t("settings.lastUsed"),
              cell: (row) => (
                <span title={`${t("settings.createdAt")}: ${formatDate(String(row.createdAt), { locale: lng })}`}>
                  {row.lastUsedAt
                    ? formatDateTime(String(row.lastUsedAt), { locale: lng })
                    : t("settings.neverUsed")}
                </span>
              ),
            },
          ]}
          actions={(row) =>
            row.revoked ? null : (
              <Toolbar>
                <IconButton
                  variant="ghost"
                  aria-label={t("settings.regenerate")}
                  title={t("settings.regenerate")}
                  disabled={regenerateKey.isPending}
                  onClick={() => void confirmKeyAction("regenerate", Number(row.id))}
                >
                  <IconRefresh size={18} />
                </IconButton>
                <IconButton
                  variant="ghost"
                  className="user-settings__danger-icon"
                  aria-label={t("settings.revoke")}
                  title={t("settings.revoke")}
                  disabled={revokeKey.isPending}
                  onClick={() => void confirmKeyAction("revoke", Number(row.id))}
                >
                  <IconTrash size={18} />
                </IconButton>
              </Toolbar>
            )
          }
        />
      </Stack>
    </Section>
  );
}
